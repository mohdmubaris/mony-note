/** Notification permission for web, installed PWA and the iPhone / Android apps */
export type NotifState = 'granted' | 'denied' | 'default' | 'unsupported'

export const isNativeApp = () => !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()

export async function notificationState(): Promise<NotifState> {
  if (isNativeApp()) {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications')
      const r = await LocalNotifications.checkPermissions()
      return r.display === 'granted' ? 'granted' : r.display === 'denied' ? 'denied' : 'default'
    } catch {
      return 'unsupported'
    }
  }
  if (typeof Notification === 'undefined') return 'unsupported' // e.g. iPhone Safari before "Add to Home Screen"
  return Notification.permission as NotifState
}

export async function askNotifications(): Promise<NotifState> {
  if (isNativeApp()) {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications')
      const r = await LocalNotifications.requestPermissions()
      localStorage.setItem('notif-ok', r.display === 'granted' ? '1' : '0')
      return r.display === 'granted' ? 'granted' : 'denied'
    } catch {
      return 'unsupported'
    }
  }
  if (typeof Notification === 'undefined') return 'unsupported'
  return (await Notification.requestPermission()) as NotifState
}

/** Shows a notification in the native apps (web uses the service worker, see data.ts notify) */
export async function nativeNotify(title: string, body: string) {
  const { LocalNotifications } = await import('@capacitor/local-notifications')
  await LocalNotifications.schedule({ notifications: [{ id: Math.floor(Date.now() % 2147483647), title, body }] })
}
