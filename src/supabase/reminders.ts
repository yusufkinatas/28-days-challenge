import {
  deleteToken,
  getMessaging,
  getToken,
  isSupported
} from 'firebase/messaging'
import app from '../firebase/config'
import { getCurrentUserId, supabase } from './config'

/**
 * Daily reminder notifications.
 *
 * Each user has a `notification_settings` row in Supabase:
 *  - tokens: FCM tokens, one per device that enabled reminders
 *  - challenge_ids: challenges the user wants reminders for
 *  - reminders_enabled: true while challenge_ids is non-empty
 *  - time_zone: IANA time zone of the last device that opened the app
 *  - last_active_date: local YYYY-MM-DD of the last time the app was opened
 *
 * The pushes themselves still go through Firebase Cloud Messaging, which is
 * the only part of Firebase the app keeps.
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

type SettingsRow = {
  user_id: string
  tokens: string[] | null
  challenge_ids: string[] | null
  reminders_enabled: boolean | null
  time_zone: string | null
  last_active_date: string | null
}

const SW_URL = '/sw.js'
const TOKEN_KEY = 'pushToken'
const activeKey = (uid: string) => `lastActiveRecorded:${uid}`

const readRow = async (uid: string) => {
  const { data, error } = await supabase
    .from('notification_settings')
    .select('*')
    .eq('user_id', uid)
    .maybeSingle()
  if (error) throw error
  return data as SettingsRow | null
}

// Read the row, let `change` edit it, write it back.
const patchSettings = async (
  uid: string,
  change: (row: SettingsRow) => Partial<SettingsRow>
) => {
  const current = (await readRow(uid)) ?? {
    user_id: uid,
    tokens: [],
    challenge_ids: [],
    reminders_enabled: false,
    time_zone: null,
    last_active_date: null
  }
  const { error } = await supabase
    .from('notification_settings')
    .upsert({ user_id: uid, ...change(current) })
  if (error) throw error
}

const add = (list: string[] | null, value: string) => [
  ...new Set([...(list ?? []), value])
]
const remove = (list: string[] | null, value: string) =>
  (list ?? []).filter((item) => item !== value)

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
  const row = await readRow(uid)
  if (!row) return null
  return {
    tokens: row.tokens ?? [],
    challengeIds: row.challenge_ids ?? [],
    remindersEnabled: !!row.reminders_enabled,
    timeZone: row.time_zone ?? undefined,
    lastActiveDate: row.last_active_date ?? undefined
  }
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

  await patchSettings(uid, () => ({
    last_active_date: today,
    time_zone: timeZone
  }))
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

  await patchSettings(uid, (row) => ({
    tokens: add(previous ? remove(row.tokens, previous) : row.tokens, token),
    time_zone: getTimeZone()
  }))
}

export class NotificationPermissionError extends Error {}

export const enableChallengeReminder = async (challengeId: string) => {
  const uid = await getCurrentUserId()
  if (!uid) throw new Error('User not authenticated')

  const permission = await Notification.requestPermission()
  if (permission !== 'granted') {
    throw new NotificationPermissionError('Notification permission denied')
  }

  const token = await getDeviceToken()

  await patchSettings(uid, (row) => ({
    tokens: add(row.tokens, token),
    challenge_ids: add(row.challenge_ids, challengeId),
    reminders_enabled: true,
    time_zone: getTimeZone(),
    last_active_date: getLocalDate()
  }))
}

export const disableChallengeReminder = async (challengeId: string) => {
  const uid = await getCurrentUserId()
  if (!uid) throw new Error('User not authenticated')

  await patchSettings(uid, (row) => {
    const remaining = remove(row.challenge_ids, challengeId)
    return { challenge_ids: remaining, reminders_enabled: remaining.length > 0 }
  })
}

/**
 * Stop sending pushes to this device for the current user (used on logout
 * so another account signing in on the same device doesn't get them).
 */
export const removeDeviceToken = async () => {
  const uid = await getCurrentUserId()
  const token = localStorage.getItem(TOKEN_KEY)
  if (!uid || !token) return

  await patchSettings(uid, (row) => ({ tokens: remove(row.tokens, token) }))
  localStorage.removeItem(TOKEN_KEY)
  try {
    await deleteToken(getMessaging(app))
  } catch {
    // ignore: token may already be invalid
  }
}
