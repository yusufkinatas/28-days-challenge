/**
 * Push notifications for 28 Days Challenge.
 *
 * Runs on a schedule in GitHub Actions (.github/workflows/notifications.yml).
 * Accounts and data live in Supabase; the pushes go out through Firebase
 * Cloud Messaging, which works on the free Spark plan. Each run:
 *
 *  1. Daily reminder: from 20:00 in the user's local time until midnight,
 *     sends one reminder per day to users who turned on notifications for an
 *     active challenge and haven't opened the app that day.
 *  2. New participant: notifies participants (with notifications on for the
 *     challenge) when someone new has joined since the last run.
 *
 * Credentials (GitHub Actions secrets):
 *  - FIREBASE_ADMIN_SERVICE_ACCOUNT: service account JSON with the Firebase
 *    Cloud Messaging Admin role (the workflow passes the Hosting deploy secret)
 *  - SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY: the Supabase project and its
 *    secret (service role) key, which bypasses row level security
 */
const { initializeApp, cert } = require('firebase-admin/app')
const { getMessaging } = require('firebase-admin/messaging')
const { createClient } = require('@supabase/supabase-js')

const REMINDER_HOUR = 20 // reminders go out from 20:00 local time
const ONE_DAY = 24 * 60 * 60 * 1000
const APP_URL = 'https://days-challenge-96f21.web.app'

const MESSAGES = [
  "Don't break the streak! 🔥 Take a minute to check in on your challenge today.",
  "Your challenge is waiting ⏳ Log today's progress before the day ends.",
  'Small steps every day 💪 Remember to update your challenge today.',
  'Today still counts! ✅ Check in on your challenge before you call it a day.'
]

const INVALID_TOKEN_ERRORS = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument'
])

// Hour (0-23) and YYYY-MM-DD date for `now` in the given IANA time zone
function localParts(now, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(now)
  const get = (type) => parts.find((p) => p.type === type).value
  return {
    hour: Number(get('hour')),
    date: `${get('year')}-${get('month')}-${get('day')}`
  }
}

function safeLocalParts(now, timeZone) {
  try {
    return localParts(now, timeZone || 'UTC')
  } catch {
    return localParts(now, 'UTC')
  }
}

const isOver = (c, nowMs) => nowMs >= c.endDate + ONE_DAY

function joinNames(names) {
  if (names.length === 1) return names[0]
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

// Throw on a failed Supabase call, otherwise hand back its data
function ok({ data, error }) {
  if (error) throw new Error(error.message)
  return data
}

const without = (list, gone) => list.filter((item) => !gone.includes(item))

const updateSettings = async (db, uid, patch) =>
  ok(await db.from('notification_settings').update(patch).eq('user_id', uid))

// Send a webpush to tokens; returns tokens that are no longer valid
async function sendPush(tokens, { title, body, path, tag }) {
  const response = await getMessaging().sendEachForMulticast({
    tokens,
    data: { title, body, url: path, tag },
    webpush: {
      headers: { Urgency: 'high', TTL: String(4 * 60 * 60) },
      notification: {
        title,
        body,
        icon: '/icons/icon-192.png',
        badge: '/icons/badge-96.png',
        tag
      },
      fcmOptions: { link: `${APP_URL}${path}` }
    }
  })
  const invalid = []
  response.responses.forEach((r, i) => {
    if (!r.success && INVALID_TOKEN_ERRORS.has(r.error && r.error.code)) {
      invalid.push(tokens[i])
    }
  })
  return { invalid, successCount: response.successCount }
}

async function sendDailyReminder(db, settings, challenges, now) {
  const uid = settings.user_id
  const tokens = settings.tokens || []
  if (tokens.length === 0) return 'no-tokens'

  const local = safeLocalParts(now, settings.time_zone)
  if (local.hour < REMINDER_HOUR) return 'not-time'
  if (settings.last_notified_date === local.date) return 'already-sent'
  if (settings.last_active_date === local.date) return 'active-today'

  const nowMs = now.getTime()
  const active = (settings.challenge_ids || [])
    .map((id) => challenges.get(id))
    .filter(
      (c) =>
        c &&
        c.participants.includes(uid) &&
        nowMs >= c.startDate &&
        !isOver(c, nowMs)
    )
  if (active.length === 0) return 'no-active-challenge'

  const title =
    active.length === 1
      ? `${active[0].title} 🗓️`
      : `You have ${active.length} active challenges 🗓️`
  const body = MESSAGES[Math.floor(Math.random() * MESSAGES.length)]
  const path = active.length === 1 ? `/challenges/${active[0].id}` : '/'

  const { invalid, successCount } = await sendPush(tokens, {
    title,
    body,
    path,
    tag: 'daily-reminder'
  })

  const update = { last_notified_date: local.date }
  if (invalid.length > 0) update.tokens = without(tokens, invalid)
  await updateSettings(db, uid, update)

  return successCount > 0 ? 'sent' : 'failed'
}

async function sendJoinNotifications(db, challenges, settingsByUid, now) {
  const ids = [...challenges.keys()]
  if (ids.length === 0) return 0
  const stateRows = ok(
    await db.from('notification_state').select('*').in('challenge_id', ids)
  )
  const stateById = new Map(stateRows.map((row) => [row.challenge_id, row]))
  const remember = async (id, participants) =>
    ok(
      await db
        .from('notification_state')
        .upsert({ challenge_id: id, known_participants: participants })
    )

  let sent = 0
  for (const id of ids) {
    const challenge = challenges.get(id)
    const participants = challenge.participants
    const state = stateById.get(id)

    // First time we see this challenge: remember participants, notify nobody
    if (!state) {
      await remember(id, participants)
      continue
    }

    const known = new Set(state.known_participants || [])
    const newcomers = participants.filter((uid) => !known.has(uid))
    if (newcomers.length === 0) continue

    await remember(id, participants)
    if (isOver(challenge, now.getTime())) continue

    const profiles = ok(
      await db.from('profiles').select('id, display_name').in('id', newcomers)
    )
    const nameById = new Map(profiles.map((p) => [p.id, p.display_name]))
    const who = joinNames(newcomers.map((uid) => nameById.get(uid) || 'Someone'))

    for (const uid of participants) {
      if (newcomers.includes(uid)) continue
      const settings = settingsByUid.get(uid)
      if (!settings) continue
      const tokens = settings.tokens || []
      if (tokens.length === 0) continue
      if (!(settings.challenge_ids || []).includes(challenge.id)) continue

      const { invalid } = await sendPush(tokens, {
        title: `${challenge.title} 👋`,
        body: `${who} just joined the challenge. Time to step it up!`,
        path: `/challenges/${challenge.id}`,
        tag: `joined-${challenge.id}`
      })
      if (invalid.length > 0) {
        settings.tokens = without(tokens, invalid)
        await updateSettings(db, uid, { tokens: settings.tokens })
      }
      sent++
    }
  }
  return sent
}

async function main() {
  const raw = process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT
  if (!raw) throw new Error('FIREBASE_ADMIN_SERVICE_ACCOUNT is not set')
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set')
  }
  initializeApp({ credential: cert(JSON.parse(raw)) })

  const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  })
  const now = new Date()

  const allSettings = ok(
    await db
      .from('notification_settings')
      .select('*')
      .eq('reminders_enabled', true)
  )
  const settingsByUid = new Map(allSettings.map((s) => [s.user_id, s]))

  // Load every challenge someone wants notifications for
  const challengeIds = new Set()
  allSettings.forEach((s) =>
    (s.challenge_ids || []).forEach((id) => challengeIds.add(id))
  )
  const challenges = new Map()
  if (challengeIds.size > 0) {
    const rows = ok(
      await db
        .from('challenges')
        .select('id, title, start_date, end_date, participants')
        .in('id', [...challengeIds])
    )
    rows.forEach((row) =>
      challenges.set(row.id, {
        id: row.id,
        title: row.title,
        startDate: Number(row.start_date),
        endDate: Number(row.end_date),
        participants: row.participants || []
      })
    )
  }

  // Drop subscriptions to deleted/finished challenges or ones the user left
  const nowMs = now.getTime()
  for (const settings of allSettings) {
    const ids = settings.challenge_ids || []
    const stale = ids.filter((id) => {
      const c = challenges.get(id)
      return !c || isOver(c, nowMs) || !c.participants.includes(settings.user_id)
    })
    if (stale.length > 0) {
      settings.challenge_ids = without(ids, stale)
      settings.reminders_enabled = settings.challenge_ids.length > 0
      await updateSettings(db, settings.user_id, {
        challenge_ids: settings.challenge_ids,
        reminders_enabled: settings.reminders_enabled
      })
    }
  }

  const results = await Promise.allSettled(
    allSettings.map((s) => sendDailyReminder(db, s, challenges, now))
  )
  const summary = {}
  results.forEach((r, i) => {
    const key = r.status === 'fulfilled' ? r.value : 'error'
    summary[key] = (summary[key] || 0) + 1
    if (r.status === 'rejected') {
      console.error(`Reminder failed for ${allSettings[i].user_id}:`, r.reason)
    }
  })

  const joinSent = await sendJoinNotifications(
    db,
    challenges,
    settingsByUid,
    now
  )

  console.log(
    JSON.stringify({ users: allSettings.length, reminders: summary, joinSent })
  )
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}

module.exports = { localParts }
