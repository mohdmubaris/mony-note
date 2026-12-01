/** Push notifications from the admin dashboard (Firebase Cloud Messaging, web). Native apps use their own plugin. */
import { authConfigured, firebaseApp, firebaseConfig } from './auth'
import { publicConfig, registerPushToken } from './cloud'

const ENV_VAPID = import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined
export const pushAvailable = authConfigured && 'serviceWorker' in navigator && 'Notification' in window

export async function enablePush(onForeground?: (title: string, body: string) => void): Promise<boolean> {
  // public push key: from the admin dashboard (Integrations), or the build-time env
  const VAPID = (await publicConfig()).vapidKey || ENV_VAPID
  if (!pushAvailable || !VAPID) throw new Error('Push notifications are not set up yet.')
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') throw new Error('Notifications are blocked. Allow them in your browser or phone settings.')
  const qs = new URLSearchParams(Object.entries(firebaseConfig).filter(([, v]) => !!v) as [string, string][])
  const reg = await navigator.serviceWorker.register(`/firebase-messaging-sw.js?${qs}`, { scope: '/firebase-cloud-messaging-push-scope' })
  const [app, m] = await Promise.all([firebaseApp(), import('firebase/messaging')])
  if (!(await m.isSupported())) throw new Error('This browser does not support push notifications.')
  const messaging = m.getMessaging(app)
  const token = await m.getToken(messaging, { vapidKey: VAPID, serviceWorkerRegistration: reg })
  if (!token) return false
  await registerPushToken(token)
  localStorage.setItem('push-token', token)
  m.onMessage(messaging, (p) => onForeground?.(p.notification?.title ?? 'Money Note', p.notification?.body ?? ''))
  return true
}

export async function disablePush() {
  const token = localStorage.getItem('push-token')
  if (!token || !authConfigured) return
  try {
    const [app, m, fs] = await Promise.all([firebaseApp(), import('firebase/messaging'), import('firebase/firestore')])
    await m.deleteToken(m.getMessaging(app))
    await fs.deleteDoc(fs.doc(fs.getFirestore(app), 'pushTokens', token))
  } catch {
    /* ignore */
  }
  localStorage.removeItem('push-token')
}
