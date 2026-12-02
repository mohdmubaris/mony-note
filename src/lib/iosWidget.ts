import { Capacitor, registerPlugin } from '@capacitor/core'

/**
 * iPhone home-screen widgets (WidgetKit). The app writes its summary into the shared App Group,
 * then asks iOS to redraw the widgets. Does nothing on other platforms or older app builds.
 */
const W = registerPlugin<{
  update(o: { json: string }): Promise<void>
  takeAction(): Promise<{ action: string | null }>
  setQuick(o: { currency: string; categories: { expense: string[]; income: string[] }; favorite?: { id: number; name: string; emoji: string }; water?: number }): Promise<void>
  takeQuick(): Promise<{
    items: { type: 'expense' | 'income'; amount: number; category?: string; note?: string; at: number }[]
    water?: { ml: number; at: number }[]
    captures?: { text: string; category?: string; at: number }[]
  }>
  diagnose(): Promise<{ group: string; container: boolean; widgetSeenAt: number | null; widgetGroup: string | null; timeSensitive?: boolean }>
  addListener(e: 'action', cb: () => void): Promise<{ remove: () => void }>
}>('MonyWidgetsIOS')

/**
 * Can the app and its widgets see each other? They talk through a shared storage area (App Group).
 * Sideloading tools sometimes install the app without it — then widgets show nothing and their entries never arrive.
 */
export type WidgetLink = 'ok' | 'no-group' | 'not-seen' | 'other-group' | 'old-app' | 'n/a'
export async function iosWidgetLink(): Promise<{ state: WidgetLink; group?: string; seen?: number | null }> {
  if (Capacitor.getPlatform() !== 'ios') return { state: 'n/a' }
  try {
    const r = await W.diagnose()
    if (!r.container) return { state: 'no-group', group: r.group }
    if (!r.widgetSeenAt) return { state: 'not-seen', group: r.group }
    if (r.widgetGroup && r.widgetGroup !== r.group) return { state: 'other-group', group: r.group, seen: r.widgetSeenAt }
    return { state: 'ok', group: r.group, seen: r.widgetSeenAt }
  } catch {
    return { state: 'old-app' }
  }
}

/**
 * May this iPhone install send Time Sensitive notifications? Only when it was signed with Apple's
 * Time Sensitive entitlement (App Store / paid developer builds). Sideloaded builds (free Apple ID)
 * lose it, and iOS then silently drops every Time Sensitive notification — so they must go out as normal ones.
 * Older app builds don't report it: treat that as "no" (normal notifications always arrive).
 */
let tsCache: Promise<boolean> | null = null
export function iosTimeSensitiveAllowed(): Promise<boolean> {
  if (Capacitor.getPlatform() !== 'ios') return Promise.resolve(false)
  tsCache ??= W.diagnose()
    .then((r) => r.timeSensitive === true)
    .catch(() => false)
  return tsCache
}

/** iPhone "Add expense" (Siri / Shortcuts / Back Tap / Action Button): your categories for the question */
let lastQuick = ''
export function pushIosQuick(currency: string, categories: { expense: string[]; income: string[] }, favorite?: { id: number; name: string; emoji: string }, water?: number) {
  if (Capacitor.getPlatform() !== 'ios') return
  const k = JSON.stringify([currency, categories, favorite, water])
  if (k === lastQuick) return
  lastQuick = k
  // also updates the long-press quick actions on the app icon (favourite category, water)
  W.setQuick({ currency, categories, ...(favorite ? { favorite } : {}), ...(water ? { water } : {}) }).catch(() => {})
}
/** everything saved while the app was closed: Siri / Back Tap / keypad widget entries, water glasses, bank messages */
export async function takeIosQuick() {
  const none = { items: [], water: [], captures: [] }
  if (Capacitor.getPlatform() !== 'ios') return none
  return W.takeQuick()
    .then((r) => ({ items: r.items ?? [], water: r.water ?? [], captures: r.captures ?? [] }))
    .catch(() => none)
}

/** the widget's "+" opened the app → returns 'add' once */
export async function takeIosAction(): Promise<string | null> {
  if (Capacitor.getPlatform() !== 'ios') return null
  return W.takeAction()
    .then((r) => r.action)
    .catch(() => null)
}
export function onIosAction(cb: () => void): () => void {
  if (Capacitor.getPlatform() !== 'ios') return () => {}
  let h: { remove: () => void } | null = null
  let dead = false
  W.addListener('action', cb)
    .then((x) => (dead ? x.remove() : (h = x)))
    .catch(() => {})
  return () => {
    dead = true
    h?.remove()
  }
}

let last = ''
export function pushIosWidget(json: string) {
  if (Capacitor.getPlatform() !== 'ios') return
  // the "at" time changes every call: compare without it so iOS is only asked when something changed
  const key = json.replace(/"at":\d+,/, '')
  if (key === last) return
  last = key
  W.update({ json }).catch(() => {})
}
