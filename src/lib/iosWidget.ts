import { Capacitor, registerPlugin } from '@capacitor/core'

/**
 * iPhone home-screen widgets (WidgetKit). The app writes its summary into the shared App Group,
 * then asks iOS to redraw the widgets. Does nothing on other platforms or older app builds.
 */
const W = registerPlugin<{
  update(o: { json: string }): Promise<void>
  takeAction(): Promise<{ action: string | null }>
  addListener(e: 'action', cb: () => void): Promise<{ remove: () => void }>
}>('MonyWidgetsIOS')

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
