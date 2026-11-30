/**
 * Android app: automatic capture of bank SMS, e-mail and payment-app notifications.
 *
 *  notification arrives ─► TxListenerService (native, works while the app is closed)
 *     ─► pop-up "AED 45 at Carrefour — what was it for?" [🍽️ Food] [🛒 Groceries] [More…]
 *     ─► kept on the phone ─► this file adds it when the app opens (with the chosen category)
 */
import { Capacitor, registerPlugin } from '@capacitor/core'
import { db, getSetting } from '../db'
import type { AppData } from '../store'
import type { InboxItem } from '../types'
import { addToInbox, saveFromInbox } from './capture'
import { parseMessage } from './parser'

interface NativeItem {
  id: number
  text: string
  source: 'sms' | 'email' | 'apps'
  at: number
  amount: number
  currency: string
  type: 'expense' | 'income'
  merchant: string
  categoryId?: number
  sample?: boolean
}
/** saved from the quick-add pop-up / tile / widget / iPhone Shortcut while the app was closed */
export interface QuickEntry {
  type: 'expense' | 'income'
  amount: number
  categoryId?: number
  category?: string
  note?: string
  at: number
}

/** records quick entries (validated) — shared by Android (pop-up) and iPhone (Siri / Back Tap shortcut) */
export async function recordQuick(list: QuickEntry[]) {
  let n = 0
  if (!list.length) return 0
  const [accounts, cats] = await Promise.all([db.accounts.toArray(), db.categories.toArray()])
  const acc = accounts.filter((a) => !a.archived).sort((a, b) => a.order - b.order)[0]
  if (!acc) return 0
  for (const e of list) {
    const type = e.type === 'income' ? 'income' : 'expense'
    const amount = Number(e.amount)
    if (!(amount > 0 && amount < 1e9)) continue
    let categoryId = typeof e.categoryId === 'number' && cats.some((c) => c.id === e.categoryId) ? e.categoryId : undefined
    if (categoryId == null && e.category) categoryId = cats.find((c) => !c.archived && c.kind === type && c.name.toLowerCase() === String(e.category).trim().toLowerCase())?.id
    const at = Math.min(Date.now(), Number(e.at) || Date.now())
    const d = new Date(at)
    const p = (x: number) => String(x).padStart(2, '0')
    await db.transactions.add({
      type,
      amount: Math.round(amount * 100) / 100,
      categoryId,
      accountId: acc.id!,
      note: e.note ? String(e.note).slice(0, 120) : undefined,
      date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`,
      source: 'manual',
      createdAt: Date.now(),
    })
    n++
  }
  return n
}

interface MonyCapture {
  status(): Promise<{ listener: boolean; notifications: boolean }>
  openListenerSettings(): Promise<void>
  openAppInfo(): Promise<void>
  setSecure(o: { on: boolean }): Promise<void>
  pickTone(o: { current?: string }): Promise<{ uri?: string; title?: string; cancelled?: boolean }>
  createSoundChannel(o: { id: string; name: string; sound: string; high: boolean; vibrate?: boolean }): Promise<void>
  previewTone(o: { uri?: string }): Promise<void>
  pinWidget(o: { id: number }): Promise<{ ok: boolean }>
  setLockBar(o: { on: boolean }): Promise<void>
  lockBar(): Promise<{ on: boolean }>
  setConfig(c: object): Promise<void>
  drain(): Promise<{ items: NativeItem[]; open: number; action?: string | null; water?: { ml: number; at: number }[]; quick?: QuickEntry[] }>
  setWidget(o: { json: string }): Promise<void>
  test(o: { currency: string; amount: number }): Promise<void>
  addListener(e: 'captured', cb: () => void): Promise<{ remove: () => void }>
}
const MC = registerPlugin<MonyCapture>('MonyCapture')

export const canNativeCapture = () => Capacitor.getPlatform() === 'android'

export interface CaptureSources {
  sms: boolean
  email: boolean
  apps: boolean
}
export const DEFAULT_SOURCES: CaptureSources = { sms: true, email: true, apps: true }

export async function captureStatus() {
  if (!canNativeCapture()) return { listener: false, notifications: false }
  return MC.status().catch(() => ({ listener: false, notifications: false }))
}
export const openNotificationAccess = () => MC.openListenerSettings()
export const openAppInfo = () => MC.openAppInfo().catch(() => {})
/** Android: choose any sound on the phone (ringtones, notification and alarm tones) */
export const pickPhoneTone = (current?: string) => MC.pickTone({ current })
export const createSoundChannel = (o: { id: string; name: string; sound: string; high: boolean; vibrate?: boolean }) => MC.createSoundChannel(o).catch(() => {})
export const previewPhoneTone = (uri?: string) => MC.previewTone({ uri }).catch(() => {})

/** Android: asks the launcher to place "My widget" (showing this custom widget) on the home screen */
export const pinPhoneWidget = (id: number) => MC.pinWidget({ id }).catch(() => ({ ok: false }))

/** Android: a quiet pinned "Quick add" notification (Expense · Income · Water) that shows on the lock screen */
export const setLockBar = (on: boolean) => MC.setLockBar({ on }).catch(() => {})
export const lockBarOn = () => MC.lockBar().then((r) => r.on).catch(() => false)

/** Android: hide the app from screenshots, screen recording and the recent-apps preview */
export const setSecureScreen = (on: boolean) => (canNativeCapture() ? MC.setSecure({ on }).catch(() => {}) : Promise.resolve())
export const sendTestPopup = (currency: string) => MC.test({ currency, amount: 45.5 })

/** tells the native side which category buttons to offer (most used first) and the merchants it learned */
export async function pushCaptureConfig(d: AppData) {
  if (!canNativeCapture()) return
  const since = Date.now() - 120 * 864e5
  const uses = new Map<number, number>()
  for (const t of d.txs) if (t.categoryId != null && new Date(t.date).getTime() > since) uses.set(t.categoryId, (uses.get(t.categoryId) ?? 0) + 1)
  const list = (kind: 'expense' | 'income') =>
    d.categories
      .filter((c) => c.kind === kind && !c.archived)
      .sort((a, b) => (uses.get(b.id!) ?? 0) - (uses.get(a.id!) ?? 0) || a.order - b.order)
      .slice(0, 16)
      .map((c) => ({ id: c.id, name: c.name, emoji: c.emoji }))
  const rules: Record<string, number> = {}
  for (const r of (await db.rules.toArray()).sort((a, b) => b.hits - a.hits).slice(0, 400)) if (r.keyword.length >= 4) rules[r.keyword] = r.categoryId
  await MC.setConfig({
    currency: (d.settings.currency as string) || '',
    enabled: d.settings.captureOn !== false,
    popup: d.settings.capturePopup !== false,
    sources: { ...DEFAULT_SOURCES, ...((d.settings.captureSources as Partial<CaptureSources>) ?? {}) },
    categories: { expense: list('expense'), income: list('income') },
    rules,
  }).catch(() => {})
}

/**
 * Takes what the phone captured since last time.
 * Returns how many were recorded (category chosen on the pop-up), how many wait in the Inbox,
 * and the Inbox item to open if the user tapped the pop-up.
 */
export async function drainCaptured(): Promise<{ saved: number; waiting: number; open?: InboxItem; action?: string | null; water: number; quick: number }> {
  if (!canNativeCapture()) return { saved: 0, waiting: 0, water: 0, quick: 0 }
  const { items, open, action, water = [], quick = [] } = await MC.drain()
  const quickAdded = await recordQuick(quick)
  // water added with the home-screen widget's "+" button
  let waterMl = 0
  for (const w of water) {
    if (!(w.ml > 0 && w.ml <= 5000)) continue
    await db.water.add({ ml: Math.round(w.ml), at: Math.min(Date.now(), Number(w.at) || Date.now()) })
    waterMl += w.ml
  }
  const map: Record<string, number> = JSON.parse(localStorage.getItem('cap-map') || '{}')
  let saved = 0
  let waiting = 0
  for (const it of items) {
    if (it.sample) continue // the tutorial's sample pop-up is not a real payment
    let inboxId = map[it.id]
    if (inboxId == null) {
      // the app's own parser knows more banks; the phone's quick check fills any gap
      const p = parseMessage(it.text)
      const parsed = {
        ...p,
        amount: p.amount ?? it.amount,
        currency: p.currency ?? (it.currency || undefined),
        type: p.type ?? it.type,
        merchant: p.merchant ?? (it.merchant || undefined),
      }
      const r = await addToInbox(it.text, it.source === 'apps' ? 'notification' : it.source, parsed, it.at)
      if (r.id == null) continue
      inboxId = map[it.id] = r.id
      if (r.status === 'saved') saved++
      else if (it.categoryId == null) waiting++
    }
    if (it.categoryId != null) {
      const row = await db.inbox.get(inboxId)
      if (row?.status === 'pending') {
        await saveFromInbox(inboxId, { categoryId: it.categoryId, type: it.type })
        saved++
      }
    }
  }
  // forget old mappings
  const ids = Object.keys(map).map(Number).sort((a, b) => b - a)
  for (const k of ids.slice(300)) delete map[k]
  localStorage.setItem('cap-map', JSON.stringify(map))
  const openRow = open > 0 && map[open] != null ? await db.inbox.get(map[open]) : undefined
  return { saved, waiting, open: openRow?.status === 'pending' ? openRow : undefined, action, water: waterMl, quick: quickAdded }
}

/** Android home-screen widgets: send the latest summary */
export function pushWidgetData(json: string) {
  if (!canNativeCapture()) return
  MC.setWidget({ json }).catch(() => {})
}

/** live: something was captured while the app is open */
export function onCaptured(cb: () => void): () => void {
  if (!canNativeCapture()) return () => {}
  let h: { remove: () => void } | null = null
  let dead = false
  MC.addListener('captured', cb).then((x) => (dead ? x.remove() : (h = x)))
  return () => {
    dead = true
    h?.remove()
  }
}

export async function captureIntroSeen() {
  return !!(await getSetting('captureIntro', false))
}
