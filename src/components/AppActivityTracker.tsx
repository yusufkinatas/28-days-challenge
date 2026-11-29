import { useEffect } from 'react'
import { useAuth } from '../context/AuthContext'
import { recordAppOpen, syncDeviceToken } from '../firebase/reminders'

/**
 * Records that the user opened the app today (so the 20:00 reminder is
 * skipped) and keeps this device's push token up to date.
 */
export function AppActivityTracker() {
  const { currentUser } = useAuth()

  useEffect(() => {
    if (!currentUser) return
    const uid = currentUser.uid

    const track = () => {
      if (document.visibilityState !== 'visible') return
      recordAppOpen(uid).catch((err) =>
        console.error('Failed to record app activity:', err)
      )
    }

    track()
    syncDeviceToken(uid).catch((err) =>
      console.error('Failed to sync push token:', err)
    )

    document.addEventListener('visibilitychange', track)
    return () => document.removeEventListener('visibilitychange', track)
  }, [currentUser])

  return null
}
