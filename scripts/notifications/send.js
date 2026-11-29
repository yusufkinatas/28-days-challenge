/**
 * Push notifications for 28 Days Challenge.
 *
 * Runs on a schedule in GitHub Actions (.github/workflows/notifications.yml),
 * so no paid Firebase plan is needed: FCM and Firestore work on the free
 * Spark plan. Each run:
 *
 *  1. Daily reminder: from 20:00 in the user's local time until midnight,
 *     sends one reminder per day to users who turned on notifications for an
 *     active challenge and haven't opened the app that day.
 *  2. New participant: notifies participants (with notifications on for the
 *     challenge) when someone new has joined since the last run.
 *
 * Credentials: FIREBASE_ADMIN_SERVICE_ACCOUNT env var holding a service
 * account JSON with the Cloud Datastore User and Firebase Cloud Messaging
 * Admin roles (the workflow passes the Hosting deploy secret).
 */
const { initializeApp, cert } = require('firebase-admin/app')
const { getFirestore, FieldValue } = require('firebase-admin/firestore')
const { getMessaging } = require('firebase-admin/messaging')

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

async function sendDailyReminder(db, userDoc, challenges, now) {
  const uid = userDoc.id
  const settings = userDoc.data()
  const tokens = settings.tokens || []
  if (tokens.length === 0) return 'no-tokens'

  const local = safeLocalParts(now, settings.timeZone)
  if (local.hour < REMINDER_HOUR) return 'not-time'
  if (settings.lastNotifiedDate === local.date) return 'already-sent'
  if (settings.lastActiveDate === local.date) return 'active-today'

  const nowMs = now.getTime()
  const active = (settings.challengeIds || [])
    .map((id) => challenges.get(id))
    .filter(
      (c) =>
        c &&
        (c.participants || []).includes(uid) &&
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

  const update = { lastNotifiedDate: local.date }
  if (invalid.length > 0) update.tokens = FieldValue.arrayRemove(...invalid)
  await userDoc.ref.update(update)

  return successCount > 0 ? 'sent' : 'failed'
}

async function sendJoinNotifications(db, challenges, settingsByUid, now) {
  const stateCol = db.collection('notificationState')
  const ids = [...challenges.keys()]
  if (ids.length === 0) return 0
  const stateSnaps = await db.getAll(...ids.map((id) => stateCol.doc(id)))

  let sent = 0
  for (const stateSnap of stateSnaps) {
    const challenge = challenges.get(stateSnap.id)
    const participants = challenge.participants || []

    // First time we see this challenge: remember participants, notify nobody
    if (!stateSnap.exists) {
      await stateSnap.ref.set({ knownParticipants: participants })
      continue
    }

    const known = new Set(stateSnap.data().knownParticipants || [])
    const newcomers = participants.filter((id) => !known.has(id))
    if (newcomers.length === 0) continue

    await stateSnap.ref.set({ knownParticipants: participants })
    if (isOver(challenge, now.getTime())) continue

    const profiles = await db.getAll(
      ...newcomers.map((id) => db.collection('users').doc(id))
    )
    const who = joinNames(
      profiles.map((p) => (p.exists && p.data().displayName) || 'Someone')
    )

    for (const uid of participants) {
      if (newcomers.includes(uid)) continue
      const userDoc = settingsByUid.get(uid)
      if (!userDoc) continue
      const settings = userDoc.data()
      const tokens = settings.tokens || []
      if (tokens.length === 0) continue
      if (!(settings.challengeIds || []).includes(challenge.id)) continue

      const { invalid } = await sendPush(tokens, {
        title: `${challenge.title} 👋`,
        body: `${who} just joined the challenge. Time to step it up!`,
        path: `/challenges/${challenge.id}`,
        tag: `joined-${challenge.id}`
      })
      if (invalid.length > 0) {
        await userDoc.ref.update({
          tokens: FieldValue.arrayRemove(...invalid)
        })
      }
      sent++
    }
  }
  return sent
}

async function main() {
  const raw = process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT
  if (!raw) throw new Error('FIREBASE_ADMIN_SERVICE_ACCOUNT is not set')
  initializeApp({ credential: cert(JSON.parse(raw)) })

  const db = getFirestore()
  const now = new Date()

  const settingsSnap = await db
    .collection('notificationSettings')
    .where('remindersEnabled', '==', true)
    .get()
  const settingsByUid = new Map(settingsSnap.docs.map((d) => [d.id, d]))

  // Load every challenge someone wants notifications for
  const challengeIds = new Set()
  settingsSnap.docs.forEach((d) =>
    (d.data().challengeIds || []).forEach((id) => challengeIds.add(id))
  )
  const challenges = new Map()
  if (challengeIds.size > 0) {
    const snaps = await db.getAll(
      ...[...challengeIds].map((id) => db.collection('challenges').doc(id))
    )
    snaps.forEach((s) => {
      if (s.exists) challenges.set(s.id, { id: s.id, ...s.data() })
    })
  }

  // Drop subscriptions to deleted/finished challenges or ones the user left
  const nowMs = now.getTime()
  for (const userDoc of settingsSnap.docs) {
    const ids = userDoc.data().challengeIds || []
    const stale = ids.filter((id) => {
      const c = challenges.get(id)
      return (
        !c || isOver(c, nowMs) || !(c.participants || []).includes(userDoc.id)
      )
    })
    if (stale.length > 0) {
      await userDoc.ref.update({
        challengeIds: FieldValue.arrayRemove(...stale),
        remindersEnabled: stale.length < ids.length
      })
    }
  }

  const results = await Promise.allSettled(
    settingsSnap.docs.map((d) => sendDailyReminder(db, d, challenges, now))
  )
  const summary = {}
  results.forEach((r, i) => {
    const key = r.status === 'fulfilled' ? r.value : 'error'
    summary[key] = (summary[key] || 0) + 1
    if (r.status === 'rejected') {
      console.error(`Reminder failed for ${settingsSnap.docs[i].id}:`, r.reason)
    }
  })

  const joinSent = await sendJoinNotifications(
    db,
    challenges,
    settingsByUid,
    now
  )

  console.log(
    JSON.stringify({ users: settingsSnap.size, reminders: summary, joinSent })
  )
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}

module.exports = { localParts }
