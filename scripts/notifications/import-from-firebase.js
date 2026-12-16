/**
 * One-time copy of accounts and data from Firebase (Auth + Firestore) into
 * Supabase. Run it from GitHub Actions: "Import from Firebase" workflow.
 *
 * It can be run again safely: accounts are matched by email and rows are
 * upserted, so nothing is duplicated. Firebase is only read, never changed.
 *
 * What moves:
 *  - accounts: every Firebase user with an email gets a Supabase account with
 *    the same email, already confirmed. Passwords cannot be copied: people who
 *    signed in with a password use "Forgot password?" once; Google sign-in
 *    keeps working.
 *  - users -> profiles, challenges -> challenges, completions -> completions,
 *    notificationSettings -> notification_settings,
 *    notificationState -> notification_state. Firebase user ids are replaced
 *    by the new Supabase ids everywhere; challenge ids stay the same, so old
 *    invite links keep working.
 *
 * Env: FIREBASE_ADMIN_SERVICE_ACCOUNT, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 * and DRY_RUN=true to only count what would be copied.
 */
const { initializeApp, cert } = require('firebase-admin/app')
const { getAuth } = require('firebase-admin/auth')
const { getFirestore } = require('firebase-admin/firestore')
const { createClient } = require('@supabase/supabase-js')

const DRY_RUN = process.env.DRY_RUN === 'true'

function ok({ data, error }) {
  if (error) throw new Error(error.message)
  return data
}

const chunks = (list, size) => {
  const out = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

async function upsert(db, table, rows, onConflict) {
  if (DRY_RUN) return
  for (const part of chunks(rows, 500)) {
    ok(await db.from(table).upsert(part, { onConflict }))
  }
}

// Firebase Auth users, or [] when the service account may not list them
async function listFirebaseUsers() {
  const users = []
  try {
    let pageToken
    do {
      const page = await getAuth().listUsers(1000, pageToken)
      users.push(...page.users)
      pageToken = page.pageToken
    } while (pageToken)
  } catch (err) {
    console.warn(
      'Could not list Firebase Auth users (the service account needs the ' +
        '"Firebase Authentication Admin" role). Falling back to the emails ' +
        `stored in the users collection. Reason: ${err.message}`
    )
  }
  return users
}

async function listSupabaseUsers(db) {
  const byEmail = new Map()
  for (let page = 1; ; page++) {
    const { users } = ok(await db.auth.admin.listUsers({ page, perPage: 1000 }))
    users.forEach((u) => u.email && byEmail.set(u.email.toLowerCase(), u.id))
    if (users.length < 1000) break
  }
  return byEmail
}

async function main() {
  const { FIREBASE_ADMIN_SERVICE_ACCOUNT, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } =
    process.env
  if (!FIREBASE_ADMIN_SERVICE_ACCOUNT || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error(
      'FIREBASE_ADMIN_SERVICE_ACCOUNT, SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set'
    )
  }
  initializeApp({ credential: cert(JSON.parse(FIREBASE_ADMIN_SERVICE_ACCOUNT)) })
  const fs = getFirestore()
  const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  })

  const read = async (name) =>
    (await fs.collection(name).get()).docs.map((d) => ({ id: d.id, ...d.data() }))
  const [authUsers, userDocs, challengeDocs, completionDocs, settingsDocs, stateDocs] =
    await Promise.all([
      listFirebaseUsers(),
      read('users'),
      read('challenges'),
      read('completions'),
      read('notificationSettings'),
      read('notificationState')
    ])

  // ---- accounts: one per Firebase uid that has an email
  const profileByUid = new Map(userDocs.map((u) => [u.id, u]))
  const emailByUid = new Map()
  authUsers.forEach((u) => u.email && emailByUid.set(u.uid, u.email))
  userDocs.forEach((u) => {
    if (u.email && !emailByUid.has(u.id)) emailByUid.set(u.id, u.email)
  })

  const existing = await listSupabaseUsers(db)
  const idByUid = new Map() // Firebase uid -> Supabase id
  const profiles = []
  let created = 0
  for (const [uid, email] of emailByUid) {
    const profile = profileByUid.get(uid) || {}
    const displayName = profile.displayName || email.split('@')[0] || 'User'
    let id = existing.get(email.toLowerCase())
    if (!id) {
      created++
      if (DRY_RUN) {
        id = `new:${uid}`
      } else {
        const { user } = ok(
          await db.auth.admin.createUser({
            email,
            email_confirm: true,
            user_metadata: {
              firebase_uid: uid,
              display_name: displayName,
              ...(profile.color ? { color: profile.color } : {})
            }
          })
        )
        id = user.id
      }
      existing.set(email.toLowerCase(), id)
    }
    idByUid.set(uid, id)
    profiles.push({
      id,
      display_name: displayName,
      email,
      ...(profile.color ? { color: profile.color } : {}),
      firebase_uid: uid
    })
  }
  // Two Firebase uids can share one email; keep one profile row per account
  const profileRows = [...new Map(profiles.map((p) => [p.id, p])).values()]
  await upsert(db, 'profiles', profileRows, 'id')

  const mapUids = (uids) => [
    ...new Set((uids || []).map((uid) => idByUid.get(uid)).filter(Boolean))
  ]

  // ---- challenges (ids kept)
  const challenges = []
  let skippedChallenges = 0
  for (const c of challengeDocs) {
    const createdBy = idByUid.get(c.createdBy)
    if (!createdBy) {
      skippedChallenges++
      continue
    }
    challenges.push({
      id: c.id,
      title: c.title || 'Challenge',
      created_by: createdBy,
      created_at: c.createdAt || Date.now(),
      start_date: c.startDate,
      end_date: c.endDate,
      participants: mapUids(c.participants),
      challenges: c.challenges || []
    })
  }
  await upsert(db, 'challenges', challenges, 'id')
  const challengeIds = new Set(challenges.map((c) => c.id))

  // ---- completions: one row per challenge, user, day and item (newest wins)
  const completions = new Map()
  let skippedCompletions = 0
  for (const c of completionDocs) {
    const userId = idByUid.get(c.userId)
    if (!userId || !challengeIds.has(c.challengeId) || !c.day || !c.itemId) {
      skippedCompletions++
      continue
    }
    const key = [c.challengeId, userId, c.day, c.itemId].join('|')
    const previous = completions.get(key)
    if (previous && previous.completed_at >= (c.completedAt || 0)) continue
    completions.set(key, {
      challenge_id: c.challengeId,
      user_id: userId,
      day: c.day,
      item_id: c.itemId,
      completed: !!c.completed,
      completed_at: c.completedAt || 0
    })
  }
  await upsert(
    db,
    'completions',
    [...completions.values()],
    'challenge_id,user_id,day,item_id'
  )

  // ---- reminder settings and "who already joined" state
  const settings = settingsDocs
    .filter((s) => idByUid.has(s.id))
    .map((s) => ({
      user_id: idByUid.get(s.id),
      tokens: s.tokens || [],
      challenge_ids: (s.challengeIds || []).filter((id) => challengeIds.has(id)),
      reminders_enabled: !!s.remindersEnabled,
      time_zone: s.timeZone || null,
      last_active_date: s.lastActiveDate || null,
      last_notified_date: s.lastNotifiedDate || null
    }))
  await upsert(db, 'notification_settings', settings, 'user_id')

  const states = stateDocs
    .filter((s) => challengeIds.has(s.id))
    .map((s) => ({
      challenge_id: s.id,
      known_participants: mapUids(s.knownParticipants)
    }))
  await upsert(db, 'notification_state', states, 'challenge_id')

  console.log(
    JSON.stringify(
      {
        dryRun: DRY_RUN,
        accounts: { total: idByUid.size, created },
        profiles: profileRows.length,
        challenges: { copied: challenges.length, skipped: skippedChallenges },
        completions: { copied: completions.size, skipped: skippedCompletions },
        notificationSettings: settings.length,
        notificationState: states.length
      },
      null,
      2
    )
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
