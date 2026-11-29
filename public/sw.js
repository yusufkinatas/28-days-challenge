/* eslint-disable no-restricted-globals */
// Service worker for the 28 Days Challenge PWA.
// Online-only on purpose: there is no offline caching and no fetch handler,
// so every request goes straight to the network. The worker exists to make
// the app installable and to show push notifications (daily reminders sent
// through Firebase Cloud Messaging).

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('push', (event) => {
  let payload = {}
  try {
    payload = event.data ? event.data.json() : {}
  } catch (e) {
    payload = { notification: { body: event.data && event.data.text() } }
  }

  const notification = payload.notification || {}
  const data = payload.data || {}

  const title = notification.title || data.title || '28 Days Challenge'
  const options = {
    body: notification.body || data.body || '',
    icon: notification.icon || '/icons/icon-192.png',
    badge: '/icons/badge-96.png',
    tag: data.tag || 'daily-reminder',
    // Alert (sound/vibration) again even if it replaces an older
    // notification with the same tag that's still in the tray
    renotify: true,
    data: { url: data.url || '/' }
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const targetUrl = new URL(
    (event.notification.data && event.notification.data.url) || '/',
    self.location.origin
  ).href

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.startsWith(self.location.origin) && 'focus' in client) {
            client.navigate(targetUrl)
            return client.focus()
          }
        }
        return self.clients.openWindow(targetUrl)
      })
  )
})
