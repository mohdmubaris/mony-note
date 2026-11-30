/**
 * Vibrations: a light tick on key presses, a "done" buzz when an entry is saved.
 * iPhone & Android use the Taptic Engine / vibrator through Capacitor Haptics; browsers that support it use navigator.vibrate.
 * Switched off in More → Settings → Vibration (setting "haptics").
 */
import { Capacitor } from '@capacitor/core'

let on = true
export const setHaptics = (v: boolean) => void (on = v)

const native = () => Capacitor.isNativePlatform()
const mod = () => import('@capacitor/haptics')
const web = (p: number | number[]) => {
  try {
    navigator.vibrate?.(p)
  } catch {
    /* not supported */
  }
}

/** light tick: keypad keys, chips */
export function tap() {
  if (!on) return
  if (native()) mod().then(({ Haptics, ImpactStyle }) => Haptics.impact({ style: ImpactStyle.Light })).catch(() => {})
  else web(8)
}

/** an entry was saved */
export function saved() {
  if (!on) return
  if (native()) mod().then(({ Haptics, NotificationType }) => Haptics.notification({ type: NotificationType.Success })).catch(() => {})
  else web([12, 50, 18])
}

/** something needs attention (wrong input, delete) */
export function warn() {
  if (!on) return
  if (native()) mod().then(({ Haptics, NotificationType }) => Haptics.notification({ type: NotificationType.Warning })).catch(() => {})
  else web([30, 40, 30])
}
