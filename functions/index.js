const { onSchedule } = require('firebase-functions/v2/scheduler')
const { onDocumentUpdated } = require('firebase-functions/v2/firestore')
const { logger } = require('firebase-functions')
const { initializeApp } = require('firebase-admin/app')
const { getFirestore, FieldValue } = require('firebase-admin/firestore')
const { getMessaging } = require('firebase-admin/messaging')

initializeApp()

const db = getFirestore()

const REMINDER_HOUR = 20 // 20:00 in the user's local time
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

async function processUser(docSnap, now) {
  const uid = docSnap.id
  const settings = docSnap.data()
  const tokens = settings.tokens || []
  const challengeIds = settings.challengeIds || []
  if (tokens.length === 0 || challengeIds.length === 0) return 'no-tokens'

  let local
  try {
    local = localParts(now, settings.timeZone || 'UTC')
  } catch (err) {
    local = localParts(now, 'UTC')
  }

  // Only during the 20:00 hour, at most once per day, and only if the
  // user hasn't opened the app today.
  if (local.hour !== REMINDER_HOUR) return 'not-time'
  if (settings.lastNotifiedDate === local.date) return 'already-sent'
  if (settings.lastActiveDate === local.date) return 'active-today'

  const challengeSnaps = await db.getAll(
    ...challengeIds.map((id) => db.collection('challenges').doc(id))
  )

  const nowMs = now.getTime()
  const active = []
  const stale = []
  for (const snap of challengeSnaps) {
    const c = snap.exists ? snap.data() : null
    const isParticipant = c && (c.participants || []).includes(uid)
    const ended = c && nowMs >= c.endDate + ONE_DAY
    if (!c || !isParticipant || ended) {
      stale.push(snap.id)
    } else if (nowMs >= c.startDate) {
      active.push({ id: snap.id, ...c })
    }
  }

  // Clean up reminders for finished/deleted challenges
  if (stale.length > 0) {
    const remaining = challengeIds.filter((id) => !stale.includes(id))
    await docSnap.ref.update({
      challengeIds: FieldValue.arrayRemove(...stale),
      remindersEnabled: remaining.length > 0
    })
  }

  if (active.length === 0) return 'no-active-challenge'

  const title =
    active.length === 1
      ? `${active[0].title} 🗓️`
      : `You have ${active.length} active challenges 🗓️`
  const body = MESSAGES[Math.floor(Math.random() * MESSAGES.length)]
  const path = active.length === 1 ? `/challenges/${active[0].id}` : '/'

  const invalidTokens = await sendPush(tokens, {
    title,
    body,
    path,
    tag: 'daily-reminder'
  })

  const update = { lastNotifiedDate: local.date }
  if (invalidTokens.length > 0) {
    update.tokens = FieldValue.arrayRemove(...invalidTokens)
  }
  await docSnap.ref.update(update)

  return invalidTokens.length < tokens.length ? 'sent' : 'failed'
}

/**
 * Runs every 15 minutes so users in any time zone (including :30/:45
 * offsets) get their reminder shortly after 20:00 local time.
 */
exports.dailyChallengeReminder = onSchedule(
  { schedule: 'every 15 minutes', timeZone: 'UTC', retryCount: 0 },
  async () => {
    const now = new Date()
    const snapshot = await db
      .collection('notificationSettings')
      .where('remindersEnabled', '==', true)
      .get()

    const results = await Promise.allSettled(
      snapshot.docs.map((d) => processUser(d, now))
    )

    const summary = {}
    results.forEach((r, i) => {
      const key = r.status === 'fulfilled' ? r.value : 'error'
      summary[key] = (summary[key] || 0) + 1
      if (r.status === 'rejected') {
        logger.error('Reminder failed', {
          uid: snapshot.docs[i].id,
          error: String(r.reason)
        })
      }
    })
    logger.info('Daily reminder run', { users: snapshot.size, ...summary })
  }
)

// Send a webpush to the given tokens; returns tokens that are no longer valid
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
  return invalid
}

/**
 * When someone joins a challenge, notify the other participants who have
 * notifications turned on for that challenge.
 */
exports.notifyNewParticipant = onDocumentUpdated(
  'challenges/{challengeId}',
  async (event) => {
    const before = event.data.before.data() || {}
    const after = event.data.after.data() || {}
    const oldIds = new Set(before.participants || [])
    const newIds = (after.participants || []).filter((id) => !oldIds.has(id))
    if (newIds.length === 0) return

    const { challengeId } = event.params
    if (Date.now() >= after.endDate + ONE_DAY) return // challenge is over

    const newcomerSnaps = await db.getAll(
      ...newIds.map((id) => db.collection('users').doc(id))
    )
    const names = newcomerSnaps.map(
      (s) => (s.exists && s.data().displayName) || 'Someone'
    )
    const who =
      names.length === 1
        ? names[0]
        : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

    const recipients = (after.participants || []).filter(
      (id) => !newIds.includes(id)
    )
    if (recipients.length === 0) return

    const settingsSnaps = await db.getAll(
      ...recipients.map((id) => db.collection('notificationSettings').doc(id))
    )

    await Promise.allSettled(
      settingsSnaps.map(async (snap) => {
        if (!snap.exists) return
        const settings = snap.data()
        const tokens = settings.tokens || []
        if (tokens.length === 0) return
        if (!(settings.challengeIds || []).includes(challengeId)) return

        const invalid = await sendPush(tokens, {
          title: `${after.title} 👋`,
          body: `${who} just joined the challenge. Time to step it up!`,
          path: `/challenges/${challengeId}`,
          tag: `joined-${challengeId}`
        })
        if (invalid.length > 0) {
          await snap.ref.update({ tokens: FieldValue.arrayRemove(...invalid) })
        }
      })
    )
  }
)

// Exported for local testing
exports._localParts = localParts
