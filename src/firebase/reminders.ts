import {
  arrayRemove,
  arrayUnion,
  doc,
  getDoc,
  setDoc
} from 'firebase/firestore'
import {
  deleteToken,
  getMessaging,
  getToken,
  isSupported
} from 'firebase/messaging'
import app, { auth, db } from './config'

/**
 * Daily reminder notifications.
 *
 * Each user has a `notificationSettings/{uid}` document:
 *  - tokens: FCM tokens, one per device that enabled reminders
 *  - challengeIds: challenges the user wants reminders for
 *  - remindersEnabled: true while challengeIds is non-empty
 *  - timeZone: IANA time zone of the last device that opened the app
 *  - lastActiveDate: local YYYY-MM-DD of the last time the app was opened
 *
 * scripts/notifications/send.js runs every 15 minutes on GitHub Actions and
 * sends a push from 20:00 local time to users who have reminders enabled for
 * an active challenge and haven't opened the app today. It also notifies
 * participants when someone new joins.
 */

export interface NotificationSettings {
  tokens?: string[]
  challengeIds?: string[]
  remindersEnabled?: boolean
  timeZone?: string
  lastActiveDate?: string
}

const SW_URL = '/sw.js'
const TOKEN_KEY = 'pushToken'
const activeKey = (uid: string) => `lastActiveRecorded:${uid}`

const settingsRef = (uid: string) => doc(db, 'notificationSettings', uid)

export const getTimeZone = () =>
  Intl.DateTimeFormat().resolvedOptions().timeZone

// Local calendar date as YYYY-MM-DD
export const getLocalDate = (date = new Date()) => {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export const registerServiceWorker = () => {
  if (!('serviceWorker' in navigator)) return
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(SW_URL).catch((err) => {
      console.error('Service worker registration failed:', err)
    })
  })
}

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  // iOS Safari
  (navigator as Navigator & { standalone?: boolean }).standalone === true

export const isIos = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  // iPadOS reports itself as Mac
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

export const isPushSupported = async () => {
  if (
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !('Notification' in window)
  ) {
    return false
  }
  try {
    return await isSupported()
  } catch {
    return false
  }
}

const getDeviceToken = async () => {
  const registration =
    (await navigator.serviceWorker.getRegistration(SW_URL)) ??
    (await navigator.serviceWorker.register(SW_URL))
  await navigator.serviceWorker.ready
  const token = await getToken(getMessaging(app), {
    serviceWorkerRegistration: registration
  })
  localStorage.setItem(TOKEN_KEY, token)
  return token
}

export const getNotificationSettings = async (
  uid: string
): Promise<NotificationSettings | null> => {
  const snap = await getDoc(settingsRef(uid))
  return snap.exists() ? (snap.data() as NotificationSettings) : null
}

/**
 * Record that the user opened the app today (in their local time zone).
 * Writes at most once per day per device.
 */
export const recordAppOpen = async (uid: string) => {
  const today = getLocalDate()
  const timeZone = getTimeZone()
  const marker = `${today}|${timeZone}`
  if (localStorage.getItem(activeKey(uid)) === marker) return

  await setDoc(
    settingsRef(uid),
    { lastActiveDate: today, timeZone },
    { merge: true }
  )
  localStorage.setItem(activeKey(uid), marker)
}

/**
 * Make sure this device's (possibly rotated) push token is stored, if the
 * user already granted notification permission.
 */
export const syncDeviceToken = async (uid: string) => {
  if (Notification.permission !== 'granted') return
  if (!(await isPushSupported())) return

  const previous = localStorage.getItem(TOKEN_KEY)
  const token = await getDeviceToken()
  if (token === previous) return

  await setDoc(
    settingsRef(uid),
    { tokens: arrayUnion(token), timeZone: getTimeZone() },
    { merge: true }
  )
  if (previous) {
    await setDoc(
      settingsRef(uid),
      { tokens: arrayRemove(previous) },
      { merge: true }
    )
  }
}

export class NotificationPermissionError extends Error {}

export const enableChallengeReminder = async (challengeId: string) => {
  const user = auth.currentUser
  if (!user) throw new Error('User not authenticated')

  const permission = await Notification.requestPermission()
  if (permission !== 'granted') {
    throw new NotificationPermissionError('Notification permission denied')
  }

  const token = await getDeviceToken()

  await setDoc(
    settingsRef(user.uid),
    {
      tokens: arrayUnion(token),
      challengeIds: arrayUnion(challengeId),
      remindersEnabled: true,
      timeZone: getTimeZone(),
      lastActiveDate: getLocalDate()
    },
    { merge: true }
  )
}

export const disableChallengeReminder = async (challengeId: string) => {
  const user = auth.currentUser
  if (!user) throw new Error('User not authenticated')

  const settings = await getNotificationSettings(user.uid)
  const remaining = (settings?.challengeIds ?? []).filter(
    (id) => id !== challengeId
  )

  await setDoc(
    settingsRef(user.uid),
    {
      challengeIds: arrayRemove(challengeId),
      remindersEnabled: remaining.length > 0
    },
    { merge: true }
  )
}

/**
 * Stop sending pushes to this device for the current user (used on logout
 * so another account signing in on the same device doesn't get them).
 */
export const removeDeviceToken = async () => {
  const user = auth.currentUser
  const token = localStorage.getItem(TOKEN_KEY)
  if (!user || !token) return

  await setDoc(
    settingsRef(user.uid),
    { tokens: arrayRemove(token) },
    { merge: true }
  )
  localStorage.removeItem(TOKEN_KEY)
  try {
    await deleteToken(getMessaging(app))
  } catch {
    // ignore: token may already be invalid
  }
}
