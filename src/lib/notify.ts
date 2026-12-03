/**
 * One place for every Money Note notification:
 *  • each kind can be turned on/off and marked "Time Sensitive" (iPhone) / "Priority" (Android)
 *  • quiet hours (Time Sensitive ones still come through, like iOS Focus)
 *  • phones: the things we know in advance are scheduled ON the phone, so they arrive even when the app is closed
 */
import { db, setSetting } from '../db'
import type { AppData } from '../store'
import { detectSubscriptions } from './insights'
import { cardOwed, reminderTexts } from './bills'
import { summarize } from './ledger'

export type NotifKind = 'daily' | 'bills' | 'friends' | 'planned' | 'budgets' | 'goals' | 'summary' | 'water' | 'capture' | 'news'

export const NOTIF_KINDS: {
  kind: NotifKind
  emoji: string
  title: string
  sub: string
  ts: boolean
}[] = [
  {
    kind: 'bills',
    emoji: '🧾',
    title: 'Subscriptions & card payments',
    sub: 'Before renewals, free trials ending and card due dates',
    ts: true,
  },
  {
    kind: 'friends',
    emoji: '🤝',
    title: 'Friends: money due',
    sub: 'On the day someone should pay you back, or you owe',
    ts: true,
  },
  {
    kind: 'planned',
    emoji: '🗓️',
    title: 'Bills & planned payments',
    sub: 'Rent, bills, EMIs, salary — on the days you choose',
    ts: true,
  },
  {
    kind: 'budgets',
    emoji: '🎯',
    title: 'Budget alerts',
    sub: 'When a budget reaches 80% and when it is over',
    ts: true,
  },
  {
    kind: 'capture',
    emoji: '📩',
    title: 'Payments to confirm',
    sub: 'Bank SMS / app payments: “what was it for?”',
    ts: true,
  },
  {
    kind: 'daily',
    emoji: '✍️',
    title: 'Daily spending check',
    sub: "“Have you entered today's spendings?” — every day, at your time",
    ts: false,
  },
  {
    kind: 'water',
    emoji: '💧',
    title: 'Water reminders',
    sub: 'From your water tracker settings',
    ts: false,
  },
  {
    kind: 'goals',
    emoji: '🏁',
    title: 'Saving goals',
    sub: 'Milestones and deadlines',
    ts: false,
  },
  {
    kind: 'summary',
    emoji: '📊',
    title: 'Weekly summary',
    sub: 'Sunday evening: your week in money',
    ts: false,
  },
  {
    kind: 'news',
    emoji: '📣',
    title: 'News & tips',
    sub: 'Updates from Money Note',
    ts: false,
  },
]

// ───────── sounds ─────────
/** Money Note's own tones (bundled in the apps) — iPhone can only play sounds that ship inside the app */
export const TONES: { key: string; name: string; emoji: string }[] = [
  { key: 'default', name: 'Phone default', emoji: '📱' },
  { key: 'mn_coin', name: 'Coin', emoji: '🪙' },
  { key: 'mn_cash', name: 'Cash register', emoji: '💵' },
  { key: 'mn_chime', name: 'Chime', emoji: '🎐' },
  { key: 'mn_bell', name: 'Bell', emoji: '🔔' },
  { key: 'mn_drop', name: 'Water drop', emoji: '💧' },
  { key: 'mn_soft', name: 'Soft', emoji: '🌙' },
  { key: 'mn_alert', name: 'Alert', emoji: '⏰' },
  { key: 'mn_pop', name: 'Pop', emoji: '🫧' },
  { key: 'silent', name: 'Silent', emoji: '🔕' },
]
/** every reminder starts with the gentle "Soft" tone (each can be changed in More → Notifications) */
const DEFAULT_TONE: Record<NotifKind, string> = {
  bills: 'mn_soft',
  friends: 'mn_soft',
  planned: 'mn_soft',
  budgets: 'mn_soft',
  capture: 'mn_soft',
  daily: 'mn_soft',
  water: 'mn_soft',
  goals: 'mn_soft',
  summary: 'mn_soft',
  news: 'mn_soft',
}
/** "sys:<uri>" = a sound picked from the Android phone */
export function toneName(sound: string, title?: string) {
  if (sound.startsWith('sys:')) return title || 'Phone sound'
  return TONES.find((t) => t.key === sound)?.name ?? 'Phone default'
}
export function toneEmoji(sound: string) {
  return sound.startsWith('sys:') ? '📱' : (TONES.find((t) => t.key === sound)?.emoji ?? '📱')
}

export interface NotifPrefs {
  kinds: Partial<Record<NotifKind, { on: boolean; ts: boolean; sound?: string; soundTitle?: string }>>
  quiet: { on: boolean; start: string; end: string }
  /** first daily check time (kept for older screens) */
  dailyAt: string
  /** every time of day for "Have you entered your spendings?" (1–4 times, every day) */
  dailyTimes?: string[]
  /** vibrate with notifications (Android; iPhone follows its own Sounds & Haptics settings) */
  vibrate?: boolean
  summaryDay: number // 0 = Sunday
}
export const DEFAULT_PREFS: NotifPrefs = {
  kinds: {},
  quiet: { on: false, start: '22:00', end: '07:00' },
  dailyAt: '20:00',
  summaryDay: 0,
}

export function notifPrefs(s: Record<string, unknown>): NotifPrefs {
  const p = (s.notifPrefs as Partial<NotifPrefs> | undefined) ?? {}
  // older single switches keep working
  const kinds: NotifPrefs['kinds'] = { ...(p.kinds ?? {}) }
  if (s.dailyReminder != null && !kinds.daily) kinds.daily = { on: !!s.dailyReminder, ts: false }
  if (s.notifyRenewals === false && !kinds.bills) kinds.bills = { on: false, ts: true }
  return {
    ...DEFAULT_PREFS,
    ...p,
    kinds,
    quiet: { ...DEFAULT_PREFS.quiet, ...(p.quiet ?? {}) },
    dailyAt: p.dailyAt ?? (s.reminderTime as string) ?? DEFAULT_PREFS.dailyAt,
  }
}
/** one-time update: the daily "Have you entered your spendings?" reminder on at 8 pm for everyone (changeable after) */
export async function migrateNotifDefaults(s: Record<string, unknown>) {
  if (s.notifV2) return
  const p = notifPrefs(s)
  const daily = { ...kindPref(p, 'daily'), on: true }
  await setSetting('notifPrefs', {
    ...p,
    kinds: { ...p.kinds, daily },
    dailyAt: !p.dailyAt || p.dailyAt === '21:00' ? '20:00' : p.dailyAt,
  })
  await setSetting('dailyReminder', true)
  await setSetting('notifV2', true)
}

/** the older Settings screen switch and the Notifications screen control the same reminder */
export async function setDailyReminder(s: Record<string, unknown>, patch: { on?: boolean; at?: string }) {
  const p = notifPrefs(s)
  const daily = {
    ...kindPref(p, 'daily'),
    ...(patch.on != null ? { on: patch.on } : {}),
  }
  const times = dailyTimes(p)
  await setSetting('notifPrefs', {
    ...p,
    kinds: { ...p.kinds, daily },
    ...(patch.at ? { dailyAt: patch.at, dailyTimes: [patch.at, ...times.slice(1)] } : {}),
  })
  if (patch.on != null) await setSetting('dailyReminder', patch.on)
  if (patch.at) await setSetting('reminderTime', patch.at)
}

/** the daily check times, sorted, without repeats (at least one) */
export function dailyTimes(p: NotifPrefs): string[] {
  const list = (p.dailyTimes?.length ? p.dailyTimes : [p.dailyAt]).filter((t) => /^\d{1,2}:\d{2}$/.test(t))
  const out = [...new Set(list)].sort()
  return out.length ? out.slice(0, 4) : ['20:00']
}

export function kindPref(p: NotifPrefs, k: NotifKind) {
  const meta = NOTIF_KINDS.find((x) => x.kind === k)!
  // everything starts on (the daily check too — it can be switched off or moved in More → Notifications)
  return {
    on: p.kinds[k]?.on ?? true,
    ts: p.kinds[k]?.ts ?? meta.ts,
    sound: p.kinds[k]?.sound ?? DEFAULT_TONE[k],
    soundTitle: p.kinds[k]?.soundTitle,
  }
}

/** how a notification of this kind should sound on this phone: iOS file name, or an Android channel id */
const hash = (s: string) => {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}
export async function soundFor(kind: NotifKind, p?: NotifPrefs) {
  const prefs = p ?? notifPrefs(Object.fromEntries((await db.settings.toArray()).map((s) => [s.key, s.value])))
  const k = kindPref(prefs, kind)
  const sound = k.sound || 'default'
  if (platform() === 'ios') {
    const file = sound === 'silent' ? 'mn_silent.wav' : sound.startsWith('mn_') ? `${sound}.wav` : undefined
    return { sound: file, channelId: undefined as string | undefined }
  }
  if (platform() === 'android') {
    const src = sound.startsWith('sys:') ? sound.slice(4) : sound
    // Android fixes a channel's sound and vibration when it is created → one channel per (vibration, importance, sound)
    const vibrate = prefs.vibrate !== false
    const id = `mn_${vibrate ? '' : 'q'}${k.ts ? 'p' : 'g'}_${hash(src)}`
    const { createSoundChannel } = await import('./nativeCapture')
    await createSoundChannel({
      id,
      name: `${k.ts ? 'Important' : 'Reminders'} · ${toneName(sound, k.soundTitle)}${vibrate ? '' : ' · no vibration'}`,
      sound: src,
      high: k.ts,
      vibrate,
    })
    return { sound: undefined as string | undefined, channelId: id }
  }
  return {
    sound: undefined as string | undefined,
    channelId: undefined as string | undefined,
  }
}

/** plays a tone inside the app (settings preview, and on the website when a reminder fires) */
export async function playTone(sound: string) {
  if (!sound || sound === 'silent' || sound === 'default') {
    if (sound === 'default' && platform() === 'android') (await import('./nativeCapture')).previewPhoneTone()
    return
  }
  if (sound.startsWith('sys:')) return (await import('./nativeCapture')).previewPhoneTone(sound.slice(4))
  try {
    const a = new Audio(`/tones/${sound}.wav`)
    a.volume = 0.8
    await a.play()
  } catch {
    /* autoplay blocked */
  }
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
/**
 * The notifications plugin, wrapped in a plain object.
 * NEVER return a Capacitor plugin itself from an async function: the plugin answers every
 * property, including "then", so the promise treats it as a promise and waits for a reply
 * that never comes. That froze every reminder (only water, which loads the plugin directly, worked).
 */
async function ln(): Promise<{ LN: typeof import('@capacitor/local-notifications').LocalNotifications }> {
  const { LocalNotifications } = await import('@capacitor/local-notifications')
  await checkIosTS().catch(() => {})
  if (!channelsReady && platform() === 'android') {
    channelsReady = true
    await LocalNotifications.createChannel({
      id: 'priority',
      name: 'Important (priority)',
      description: 'Bills, money due, budgets — pops up on screen',
      importance: 5,
      visibility: 0,
      vibration: true,
    }).catch(() => {})
    await LocalNotifications.createChannel({
      id: 'general',
      name: 'Reminders',
      description: 'Daily log, water, weekly summary',
      importance: 3,
      visibility: 0,
    }).catch(() => {})
  }
  return { LN: LocalNotifications }
}
/**
 * iPhone: "Time Sensitive" only when this install is allowed to send it. A sideloaded app (free Apple ID)
 * has no Time Sensitive entitlement, and iOS then drops those notifications without a word — that is why
 * only the (normal) water reminders used to arrive. Normal ("active") notifications always show on the
 * Lock Screen and in Notification Center.
 */
let iosTS = false
let iosChecked = false
async function checkIosTS() {
  if (platform() !== 'ios' || iosChecked) return
  const { iosTimeSensitiveAllowed } = await import('./iosWidget')
  iosTS = await withTimeout(iosTimeSensitiveAllowed(), 2500, 'time-sensitive check').catch(() => false)
  iosChecked = true
}
/** a native call that never answers must not block the reminders: give up after `ms` with a clear message */
function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((res, rej) => {
    const t = setTimeout(() => rej(new Error(`${what} did not answer`)), ms)
    p.then(
      (v) => (clearTimeout(t), res(v)),
      (e) => (clearTimeout(t), rej(e)),
    )
  })
}
const errText = (e: unknown) => String((e as Error)?.message ?? e ?? 'unknown error').slice(0, 140)
const level = (ts: boolean) => (ts && (platform() !== 'ios' || iosTS) ? 'timeSensitive' : 'active') as 'timeSensitive' | 'active'
/** can this phone really do Time Sensitive? (Notifications screen explains when it can't) */
export async function timeSensitiveWorks() {
  if (platform() !== 'ios') return true
  await checkIosTS()
  return iosTS
}

/** Show a notification now (if this kind is on and it isn't quiet time — Time Sensitive ignores quiet hours) */
export async function send(kind: NotifKind, title: string, body: string, opts: { force?: boolean } = {}) {
  const p = notifPrefs(Object.fromEntries((await db.settings.toArray()).map((s) => [s.key, s.value])))
  const k = kindPref(p, kind)
  if (!k.on && !opts.force) return false
  if (inQuiet(p, new Date()) && !k.ts && !opts.force) return false
  try {
    if (isNative()) {
      const { LN } = await ln()
      const snd = await soundFor(kind, p)
      await withTimeout(LN.schedule({
        notifications: [
          {
            id: Math.floor(Date.now() % 2147483) + 9_000_000,
            title,
            body,
            interruptionLevel: level(k.ts),
            channelId: snd.channelId ?? (k.ts ? 'priority' : 'general'),
            sound: snd.sound,
            extra: { kind },
          },
        ],
      }), 8000, 'notification')
      return true
    }
    playTone(k.sound)
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false
    const reg = await navigator.serviceWorker?.getRegistration()
    if (reg)
      await reg.showNotification(title, {
        body,
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        tag: kind,
      })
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
    // iPhone keeps at most 64 waiting notifications: 50 here, the rest for water reminders
    if (n >= 50) return
    if (!kindPref(p, x.kind).on) return
    if (!x.repeat && !Number.isFinite(x.at.getTime())) return
    const at = kindPref(p, x.kind).ts ? x.at : afterQuiet(p, x.at)
    if (!x.repeat && (!Number.isFinite(at.getTime()) || at <= now || at > soon)) return
    out.push({ ...x, at, id: BASE + n++ })
  }
  // daily check: every day, at each time chosen (More → Notifications → Timing)
  const DAILY = [
    { title: '✍️ Have you entered your spendings?', body: "Add today's expenses now. It takes 5 seconds." },
    { title: '🧾 Anything spent since this morning?', body: 'Note it now so you don’t forget it later.' },
    { title: '✍️ Quick check: today’s spending', body: 'Coffee, taxi, groceries? Add them in a few taps.' },
    { title: '🌙 Before the day ends', body: "Have you entered today's spendings?" },
  ]
  dailyTimes(p).forEach((t, i) => {
    const [dh, dm] = t.split(':').map(Number)
    add({ kind: 'daily', at: now, repeat: { hour: Number.isFinite(dh) ? dh : 20, minute: dm || 0 }, ...DAILY[i % DAILY.length] })
  })
  // weekly summary (repeats every week)
  add({
    kind: 'summary',
    at: now,
    repeat: { hour: 19, minute: 0, weekday: p.summaryDay + 1 },
    title: 'Your week in money 📊',
    body: 'See where your money went this week.',
  })
  const safely = (fn: () => void) => {
    try {
      fn()
    } catch {
      /* skip this section, keep the rest */
    }
  }
  // friends: due dates
  safely(() => {
    for (const person of d.people) {
      if (person.archived) continue
      const s = summarize(person, d.debts)
      if (!s.byCur.length) continue
      for (const o of s.open) {
        if (!o.debt.dueDate) continue
        // each open amount has its own currency (INR and AED with one friend stay apart)
        const amt = `${o.cur} ${Math.round(o.left).toLocaleString()}`
        const theyOwe = o.debt.kind === 'gave'
        add({
          kind: 'friends',
          at: at9(o.debt.dueDate),
          title: theyOwe ? `${person.name} should pay you back today` : `Pay back ${person.name} today`,
          body: theyOwe ? `${amt} is due today. Send a friendly reminder from Money Note.` : `${amt} is due today.`,
        })
      }
    }
  })
  // planned payments
  safely(() => {
    for (const x of d.planned) {
      if (!x.active) continue
      const kind: NotifKind = x.kind === 'subscription' || x.kind === 'card' || x.trial ? 'bills' : 'planned'
      const card = x.kind === 'card' && x.cardId != null ? d.accounts.find((a) => a.id === x.cardId) : undefined
      for (const r of reminderTexts(x, fmt, d.catMap, card ? cardOwed(card, d.txs) : undefined)) {
        const at = at9(x.next)
        at.setDate(at.getDate() - r.before)
        add({ kind, at, title: r.title, body: r.body })
      }
    }
  })
  // subscriptions spotted in spending (not tracked yet): the evening before they renew
  safely(() => {
    const tracked = (name: string, amount: number) => d.planned.some((p) => (p.note ?? '').toLowerCase() === name.toLowerCase() && Math.abs(p.amount - amount) < Math.max(1, amount * 0.1))
    for (const s of detectSubscriptions(d.txs)) {
      if (tracked(s.name, s.amount)) continue
      const day = new Date(`${s.next}T18:00`)
      day.setDate(day.getDate() - 1)
      add({
        kind: 'bills',
        at: day,
        title: `${s.name} renews tomorrow`,
        body: `About ${fmt(s.amount)} will be charged.`,
      })
    }
  })
  // saving goals: a week before the deadline
  safely(() => {
    for (const g of d.goals) {
      if (g.done || !g.deadline) continue
      const day = at9(g.deadline)
      day.setDate(day.getDate() - 7)
      add({
        kind: 'goals',
        at: day,
        title: `${g.emoji} ${g.name}: one week left`,
        body: 'Check how close you are to your goal.',
      })
    }
  })
  return out
}

let lastKey = ''
/** bump to make every phone replace what it has waiting (e.g. after fixing how notifications are built) */
const NOTIF_FORMAT = 2
/** (re)schedule everything on the phone — cheap, runs when data or settings change */
export async function scheduleAll(d: AppData, force = false): Promise<ScheduleResult | null> {
  if (!isNative()) return null
  let step = 'preparing'
  try {
    return await scheduleAllInner(d, force, (s) => (step = s))
  } catch (e) {
    lastKey = ''
    // every failure is shown in More → Notifications ("Waiting on this phone"), never swallowed
    const r = { at: Date.now(), planned: 0, failed: 0, error: `${step}: ${errText(e)}` }
    saveResult(r)
    return r
  }
}

async function scheduleAllInner(d: AppData, force: boolean, at: (step: string) => void): Promise<ScheduleResult | null> {
  const p = notifPrefs(d.settings)
  const list = plan(d, p)
  await checkIosTS().catch(() => {})
  const key = JSON.stringify([NOTIF_FORMAT, iosTS, ...list.map((x) => [x.at.getTime(), x.title, x.repeat, kindPref(p, x.kind).ts, kindPref(p, x.kind).sound])])
  if (key === lastKey && !force) return null
  at('loading the notifications plugin')
  const { LN } = await ln()
  // no permission yet: ask (only when the person tapped "Set again"), otherwise try again later
  at('checking permission')
  let perm = await withTimeout(LN.checkPermissions(), 5000, 'permission check')
  if (perm.display === 'prompt' && force) perm = await withTimeout(LN.requestPermissions(), 60000, 'permission prompt')
  if (perm.display !== 'granted') {
    const r = { at: Date.now(), planned: list.length, failed: 0, skipped: `Notifications are not allowed (${perm.display}). iPhone Settings → Money Note → Notifications → Allow.` }
    saveResult(r)
    return r
  }
  at('reading what is waiting')
  const pending = await withTimeout(LN.getPending(), 5000, 'pending list').catch(() => ({ notifications: [] as { id: number }[] }))
  const mine = pending.notifications.filter((x) => x.id >= BASE && x.id < BASE + 1000).map((x) => ({ id: x.id }))
  at('clearing old reminders')
  if (mine.length) await withTimeout(LN.cancel({ notifications: mine }), 5000, 'clearing').catch(() => {})
  // iPhone keeps at most 64 waiting notifications in total: leave room for the water reminders
  const others = pending.notifications.filter((x) => !(x.id >= BASE && x.id < BASE + 1000)).length
  const room = Math.max(8, 62 - others)
  const chosen = list.filter((x) => x.repeat).concat(list.filter((x) => !x.repeat).sort((a, b) => a.at.getTime() - b.at.getTime())).slice(0, room)
  if (!chosen.length) {
    lastKey = key
    const r = { at: Date.now(), planned: 0, failed: 0 }
    saveResult(r)
    return r
  }
  at('preparing sounds')
  const sounds = new Map<NotifKind, Awaited<ReturnType<typeof soundFor>>>()
  for (const x of chosen) if (!sounds.has(x.kind)) sounds.set(x.kind, await withTimeout(soundFor(x.kind, p), 5000, 'sound setup').catch(() => ({ sound: undefined, channelId: undefined })))
  const items = chosen.map((x) => {
    const ts = kindPref(p, x.kind).ts
    const snd = sounds.get(x.kind)!
    return {
      id: x.id,
      title: x.title,
      body: x.body,
      interruptionLevel: level(ts),
      channelId: snd.channelId ?? (ts ? 'priority' : 'general'),
      sound: snd.sound,
      extra: { kind: x.kind },
      schedule: x.repeat
        ? {
            on: {
              hour: x.repeat.hour,
              minute: x.repeat.minute,
              ...(x.repeat.weekday ? { weekday: x.repeat.weekday } : {}),
            },
            allowWhileIdle: true,
          }
        : {
            on: { year: x.at.getFullYear(), month: x.at.getMonth() + 1, day: x.at.getDate(), hour: x.at.getHours(), minute: x.at.getMinutes() },
            allowWhileIdle: true,
          },
    }
  })
  at('scheduling')
  let failed = 0
  let error = ''
  for (let i = 0; i < items.length; i += 10) {
    const chunk = items.slice(i, i + 10)
    try {
      await withTimeout(LN.schedule({ notifications: chunk }), 8000, 'scheduling')
    } catch {
      // one bad item refuses the whole group: send them one by one
      for (const one of chunk)
        await withTimeout(LN.schedule({ notifications: [one] }), 8000, 'scheduling').catch((e) => {
          failed++
          error ||= `${one.title}: ${errText(e)}`
        })
    }
  }
  lastKey = failed ? '' : key // try again on the next change / start
  const r = { at: Date.now(), planned: items.length, failed, error }
  saveResult(r)
  return r
}

export interface ScheduleResult {
  at: number
  planned: number
  failed: number
  error?: string
  skipped?: string
}
function saveResult(r: ScheduleResult) {
  try {
    localStorage.setItem('notif-last', JSON.stringify(r))
  } catch {
    /* ignore */
  }
}
export function lastScheduleResult(): ScheduleResult | null {
  try {
    return JSON.parse(localStorage.getItem('notif-last') ?? 'null')
  } catch {
    return null
  }
}

/** what is waiting on this phone right now (More → Notifications → Upcoming) */
export async function upcomingReminders(): Promise<{ id: number; title: string; when: string }[]> {
  if (!isNative()) return []
  const { LN } = await ln()
  const r = await withTimeout(LN.getPending(), 5000, 'pending list').catch(() => ({
    notifications: [] as {
      id: number
      title?: string
      schedule?: {
        at?: string | Date
        on?: { year?: number; month?: number; day?: number; hour?: number; minute?: number; weekday?: number }
      }
    }[],
  }))
  const days = ['', 'Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays']
  const z = (n?: number) => String(n ?? 0).padStart(2, '0')
  return r.notifications
    .map((x) => {
      const s = x.schedule
      const at = s?.at ? new Date(s.at) : s?.on?.year ? new Date(s.on.year, (s.on.month ?? 1) - 1, s.on.day ?? 1, s.on.hour ?? 0, s.on.minute ?? 0) : null
      const when =
        at && Number.isFinite(at.getTime())
          ? at.toLocaleString(undefined, {
              weekday: 'short',
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
          : s?.on
            ? `${s.on.weekday ? days[s.on.weekday] : 'Every day'} at ${z(s.on.hour)}:${z(s.on.minute)}`
            : ''
      return { id: x.id, title: x.title ?? '', when, sort: at?.getTime() ?? 0 }
    })
    .sort((a, b) => a.sort - b.sort)
    .map(({ id, title, when }) => ({ id, title, when }))
}

/** water reminders follow the same Time Sensitive / priority choice */
export async function waterLevel() {
  const p = notifPrefs(Object.fromEntries((await db.settings.toArray()).map((s) => [s.key, s.value])))
  const k = kindPref(p, 'water')
  const snd = await soundFor('water', p)
  return {
    on: k.on,
    ts: k.ts,
    level: level(k.ts),
    channelId: snd.channelId ?? (k.ts ? 'priority' : 'general'),
    sound: snd.sound,
  }
}

export const testNotify = (ts: boolean) =>
  send(ts ? 'bills' : 'daily', ts ? '⏰ Time Sensitive test' : '🔔 Money Note test', ts ? 'Important alerts look like this — even in Focus.' : 'Regular reminders look like this.', { force: true })
