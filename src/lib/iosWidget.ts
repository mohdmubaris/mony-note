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
  addListener(e: 'action', cb: () => void): Promise<{ remove: () => void }>
}>('MonyWidgetsIOS')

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
