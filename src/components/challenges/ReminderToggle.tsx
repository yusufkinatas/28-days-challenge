import { Bell, BellOff, BellRing } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import {
  NotificationPermissionError,
  disableChallengeReminder,
  enableChallengeReminder,
  getNotificationSettings,
  isIos,
  isPushSupported,
  isStandalone
} from '../../firebase/reminders'

interface ReminderToggleProps {
  challengeId: string
}

/**
 * Bell button on the challenge page. Turns on push notifications for this
 * challenge: a 20:00 (local time) reminder on days the user hasn't opened the
 * app, and a notice when someone new joins.
 */
export function ReminderToggle({ challengeId }: ReminderToggleProps) {
  const { currentUser } = useAuth()
  const { addToast } = useToast()
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [supported, setSupported] = useState<boolean | null>(null)

  useEffect(() => {
    isPushSupported().then(setSupported)
  }, [])

  useEffect(() => {
    if (!currentUser) return
    getNotificationSettings(currentUser.uid)
      .then((settings) => {
        const isOn =
          !!settings?.challengeIds?.includes(challengeId) &&
          'Notification' in window &&
          Notification.permission === 'granted'
        setEnabled(isOn)
      })
      .catch((err) => console.error('Failed to load reminder settings', err))
  }, [currentUser, challengeId])

  const handleClick = async () => {
    if (busy) return

    if (!supported) {
      addToast(
        isIos() && !isStandalone()
          ? 'To get notifications, add this app to your Home Screen (Share → Add to Home Screen) and open it from there.'
          : 'Notifications are not supported in this browser.',
        'info',
        6000
      )
      return
    }

    setBusy(true)
    try {
      if (enabled) {
        await disableChallengeReminder(challengeId)
        setEnabled(false)
        addToast('Notifications turned off for this challenge', 'info')
      } else {
        await enableChallengeReminder(challengeId)
        setEnabled(true)
        addToast(
          "Notifications on! We'll remind you at 20:00 on days you haven't checked in, and let you know when someone joins.",
          'success',
          5000
        )
      }
    } catch (err) {
      console.error('Failed to update reminder', err)
      addToast(
        err instanceof NotificationPermissionError
          ? 'Notifications are blocked. Allow them in your browser or device settings.'
          : 'Could not update reminders. Please try again.',
        'error',
        5000
      )
    } finally {
      setBusy(false)
    }
  }

  if (supported === null) return null

  const Icon = enabled ? BellRing : supported ? Bell : BellOff
  const title = enabled
    ? 'Notifications on (tap to turn off)'
    : 'Turn on notifications'

  return (
    <button
      onClick={handleClick}
      disabled={busy}
      className={`disabled:opacity-50 ${
        enabled
          ? 'text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300'
          : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'
      }`}
      title={title}
      aria-label={title}
      aria-pressed={enabled}
    >
      <Icon size={20} />
    </button>
  )
}
