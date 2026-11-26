/**
 * One place for every Mony Note notification:
 *  • each kind can be turned on/off and marked "Time Sensitive" (iPhone) / "Priority" (Android)
 *  • quiet hours (Time Sensitive ones still come through, like iOS Focus)
 *  • phones: the things we know in advance are scheduled ON the phone, so they arrive even when the app is closed
 */
import { db } from '../db'
import type { AppData } from '../store'
import { detectSubscriptions } from './insights'
import { summarize } from './ledger'

export type NotifKind = 'daily' | 'bills' | 'friends' | 'planned' | 'budgets' | 'goals' | 'summary' | 'water' | 'capture' | 'news'

export const NOTIF_KINDS: { kind: NotifKind; emoji: string; title: string; sub: string; ts: boolean }[] = [
  { kind: 'bills', emoji: '🧾', title: 'Bills & subscriptions', sub: 'A day before a recurring charge renews', ts: true },
  { kind: 'friends', emoji: '🤝', title: 'Friends: money due', sub: 'On the day someone should pay you back, or you owe', ts: true },
  { kind: 'planned', emoji: '🗓️', title: 'Planned payments', sub: 'Rent, salary, EMIs on their due date', ts: true },
  { kind: 'budgets', emoji: '🎯', title: 'Budget alerts', sub: 'When a budget reaches 80% and when it is over', ts: true },
  { kind: 'capture', emoji: '📩', title: 'Payments to confirm', sub: 'Bank SMS / app payments: “what was it for?”', ts: true },
  { kind: 'daily', emoji: '✍️', title: 'Daily log reminder', sub: '“Did you record today\'s spending?”', ts: false },
  { kind: 'water', emoji: '💧', title: 'Water reminders', sub: 'From your water tracker settings', ts: false },
  { kind: 'goals', emoji: '🏁', title: 'Saving goals', sub: 'Milestones and deadlines', ts: false },
  { kind: 'summary', emoji: '📊', title: 'Weekly summary', sub: 'Sunday evening: your week in money', ts: false },
  { kind: 'news', emoji: '📣', title: 'News & tips', sub: 'Updates from Mony Note', ts: false },
]

export interface NotifPrefs {
  kinds: Partial<Record<NotifKind, { on: boolean; ts: boolean }>>
  quiet: { on: boolean; start: string; end: string }
  dailyAt: string
  summaryDay: number // 0 = Sunday
}
export const DEFAULT_PREFS: NotifPrefs = { kinds: {}, quiet: { on: false, start: '22:00', end: '07:00' }, dailyAt: '21:00', summaryDay: 0 }

export function notifPrefs(s: Record<string, unknown>): NotifPrefs {
  const p = (s.notifPrefs as Partial<NotifPrefs> | undefined) ?? {}
  // older single switches keep working
  const kinds: NotifPrefs['kinds'] = { ...(p.kinds ?? {}) }
  if (s.dailyReminder != null && !kinds.daily) kinds.daily = { on: !!s.dailyReminder, ts: false }
  if (s.notifyRenewals === false && !kinds.bills) kinds.bills = { on: false, ts: true }
  return { ...DEFAULT_PREFS, ...p, kinds, quiet: { ...DEFAULT_PREFS.quiet, ...(p.quiet ?? {}) }, dailyAt: p.dailyAt ?? (s.reminderTime as string) ?? DEFAULT_PREFS.dailyAt }
}
export function kindPref(p: NotifPrefs, k: NotifKind) {
  const meta = NOTIF_KINDS.find((x) => x.kind === k)!
  // the daily log reminder is opt-in; everything else starts on
  return { on: p.kinds[k]?.on ?? k !== 'daily', ts: p.kinds[k]?.ts ?? meta.ts }
}

const mins = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}
/** is this time inside quiet hours (which may cross midnight)? */
export function inQuiet(p: NotifPrefs, d: Date) {
  if (!p.quiet.on) return false
  const t = d.getHours() * 60 + d.getMinutes()
  const s = mins(p.quiet.start)
  const e = mins(p.quiet.end)
  return s <= e ? t >= s && t < e : t >= s || t < e
}
/** move a time out of quiet hours (to the end of them) */
export function afterQuiet(p: NotifPrefs, d: Date) {
  if (!inQuiet(p, d)) return d
  const out = new Date(d)
  const e = mins(p.quiet.end)
  out.setHours(Math.floor(e / 60), e % 60, 0, 0)
  if (out <= d) out.setDate(out.getDate() + 1)
  return out
}

const isNative = () => typeof window !== 'undefined' && !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
const platform = () => (window as unknown as { Capacitor?: { getPlatform?: () => string } }).Capacitor?.getPlatform?.() ?? 'web'

let channelsReady = false
async function ln() {
  const { LocalNotifications } = await import('@capacitor/local-notifications')
  if (!channelsReady && platform() === 'android') {
    channelsReady = true
    await LocalNotifications.createChannel({ id: 'priority', name: 'Important (priority)', description: 'Bills, money due, budgets — pops up on screen', importance: 5, visibility: 0, vibration: true }).catch(() => {})
    await LocalNotifications.createChannel({ id: 'general', name: 'Reminders', description: 'Daily log, water, weekly summary', importance: 3, visibility: 0 }).catch(() => {})
  }
  return LocalNotifications
}
const level = (ts: boolean) => (ts ? 'timeSensitive' : 'active') as 'timeSensitive' | 'active'

/** Show a notification now (if this kind is on and it isn't quiet time — Time Sensitive ignores quiet hours) */
export async function send(kind: NotifKind, title: string, body: string, opts: { force?: boolean } = {}) {
  const p = notifPrefs(Object.fromEntries((await db.settings.toArray()).map((s) => [s.key, s.value])))
  const k = kindPref(p, kind)
  if (!k.on && !opts.force) return false
  if (inQuiet(p, new Date()) && !k.ts && !opts.force) return false
  try {
    if (isNative()) {
      const LN = await ln()
      await LN.schedule({
        notifications: [{ id: Math.floor(Date.now() % 2147483) + 9_000_000, title, body, interruptionLevel: level(k.ts), channelId: k.ts ? 'priority' : 'general', extra: { kind } }],
      })
      return true
    }
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false
    const reg = await navigator.serviceWorker?.getRegistration()
    if (reg) await reg.showNotification(title, { body, icon: '/icon-192.png', badge: '/icon-192.png', tag: kind })
    else new Notification(title, { body, icon: '/icon-192.png', tag: kind })
    return true
  } catch {
    return false
  }
}

// ───────── scheduled on the phone (arrive while the app is closed) ─────────
const BASE = 8000 // ids 8000–8999 belong to this scheduler
const at9 = (day: string) => new Date(`${day}T09:00`)

export interface Planned {
  id: number
  at: Date
  title: string
  body: string
  kind: NotifKind
  repeat?: { hour: number; minute: number; weekday?: number }
}

/** everything we know in advance, as a list (pure — easy to test) */
export function plan(d: AppData, p: NotifPrefs, now = new Date()): Planned[] {
  const out: Planned[] = []
  const soon = new Date(now.getTime() + 60 * 864e5)
  const cur = (d.settings.currency as string) || ''
  const fmt = (v: number) => `${cur} ${Math.round(v).toLocaleString()}`.trim()
  let n = 0
  const add = (x: Omit<Planned, 'id'>) => {
    if (n >= 60) return
    if (!kindPref(p, x.kind).on) return
    const at = kindPref(p, x.kind).ts ? x.at : afterQuiet(p, x.at)
    if (!x.repeat && (at <= now || at > soon)) return
    out.push({ ...x, at, id: BASE + n++ })
  }
  // daily log reminder (repeats every day)
  const [dh, dm] = p.dailyAt.split(':').map(Number)
  add({ kind: 'daily', at: now, repeat: { hour: dh || 21, minute: dm || 0 }, title: 'Mony Note', body: "Did you record today's spending? ✍️ It takes 5 seconds." })
  // weekly summary (repeats every week)
  add({ kind: 'summary', at: now, repeat: { hour: 19, minute: 0, weekday: p.summaryDay + 1 }, title: 'Your week in money 📊', body: 'See where your money went this week.' })
  // friends: due dates
  for (const person of d.people) {
    if (person.archived) continue
    const s = summarize(person, d.debts)
    if (!s.balance) continue
    for (const o of s.open) {
      if (!o.debt.dueDate) continue
      const cc = person.currency || cur
      const amt = `${cc} ${Math.round(o.left).toLocaleString()}`
      add({
        kind: 'friends',
        at: at9(o.debt.dueDate),
        title: s.balance > 0 ? `${person.name} should pay you back today` : `Pay back ${person.name} today`,
        body: s.balance > 0 ? `${amt} is due today. Send a friendly reminder from Mony Note.` : `${amt} is due today.`,
      })
    }
  }
  // planned payments
  for (const x of d.planned) {
    if (!x.active) continue
    add({ kind: 'planned', at: at9(x.next), title: `Due today: ${x.note || 'planned payment'}`, body: `${fmt(x.amount)}${x.auto ? ' — it will be recorded automatically.' : ' — tap to record it.'}` })
  }
  // subscriptions: the evening before they renew
  for (const s of detectSubscriptions(d.txs)) {
    const day = new Date(`${s.next}T18:00`)
    day.setDate(day.getDate() - 1)
    add({ kind: 'bills', at: day, title: `${s.name} renews tomorrow`, body: `About ${fmt(s.amount)} will be charged.` })
  }
  // saving goals: a week before the deadline
  for (const g of d.goals) {
    if (g.done || !g.deadline) continue
    const day = at9(g.deadline)
    day.setDate(day.getDate() - 7)
    add({ kind: 'goals', at: day, title: `${g.emoji} ${g.name}: one week left`, body: 'Check how close you are to your goal.' })
  }
  return out
}

let lastKey = ''
/** (re)schedule everything on the phone — cheap, runs when data or settings change */
export async function scheduleAll(d: AppData) {
  if (!isNative()) return
  const p = notifPrefs(d.settings)
  const list = plan(d, p)
  const key = JSON.stringify(list.map((x) => [x.at.getTime(), x.title, x.repeat, kindPref(p, x.kind).ts]))
  if (key === lastKey) return
  lastKey = key
  const LN = await ln()
  const pending = await LN.getPending().catch(() => ({ notifications: [] as { id: number }[] }))
  const mine = pending.notifications.filter((x) => x.id >= BASE && x.id < BASE + 1000).map((x) => ({ id: x.id }))
  if (mine.length) await LN.cancel({ notifications: mine }).catch(() => {})
  if (!list.length) return
  await LN.schedule({
    notifications: list.map((x) => {
      const ts = kindPref(p, x.kind).ts
      return {
        id: x.id,
        title: x.title,
        body: x.body,
        interruptionLevel: level(ts),
        channelId: ts ? 'priority' : 'general',
        extra: { kind: x.kind },
        schedule: x.repeat ? { on: { hour: x.repeat.hour, minute: x.repeat.minute, ...(x.repeat.weekday ? { weekday: x.repeat.weekday } : {}) } } : { at: x.at },
      }
    }),
  }).catch(() => {})
}

/** water reminders follow the same Time Sensitive / priority choice */
export async function waterLevel() {
  const p = notifPrefs(Object.fromEntries((await db.settings.toArray()).map((s) => [s.key, s.value])))
  const k = kindPref(p, 'water')
  return { on: k.on, ts: k.ts, level: level(k.ts), channelId: k.ts ? 'priority' : 'general' }
}

export const testNotify = (ts: boolean) => send(ts ? 'bills' : 'daily', ts ? '⏰ Time Sensitive test' : '🔔 Mony Note test', ts ? 'Important alerts look like this — even in Focus.' : 'Regular reminders look like this.', { force: true })
