/**
 * Water tracker: daily goal, pace through the day, streak, friendly tips and reminders.
 * Logs are in the synced `water` table; settings in the synced `water` setting.
 */
import { db, getSetting, setSetting } from '../db'
import type { WaterLog, WaterSettings } from '../types'

export const DEFAULT_WATER: WaterSettings = {
  goal: 2000,
  unit: 'ml',
  sizes: [250, 500, 350],
  show: false,
  activity: 'normal',
  hot: false,
  reminders: { on: false, start: '08:00', end: '22:00', every: 120, smart: true },
}

export function waterSettings(s: Record<string, unknown>): WaterSettings {
  const w = (s.water as Partial<WaterSettings> | undefined) ?? {}
  return { ...DEFAULT_WATER, ...w, reminders: { ...DEFAULT_WATER.reminders, ...(w.reminders ?? {}) } }
}
export const saveWater = async (patch: Partial<WaterSettings>) => {
  const cur = waterSettings({ water: await getSetting('water', null) })
  await setSetting('water', { ...cur, ...patch, reminders: { ...cur.reminders, ...(patch.reminders ?? {}) } })
}

/**
 * Suggested daily goal: about 33 ml per kg of body weight, more when active or in hot weather.
 * Rounded to 50 ml and kept between 1.5 and 4.5 litres. (General guidance, not medical advice.)
 */
export function suggestGoal(weight?: number, activity: WaterSettings['activity'] = 'normal', hot = false) {
  let g = weight && weight > 25 && weight < 250 ? weight * 33 : 2000
  if (activity === 'high') g += 500
  else if (activity === 'low') g -= 150
  if (hot) g += 500
  return Math.max(1500, Math.min(4500, Math.round(g / 50) * 50))
}

const OZ = 29.5735
export function fmtWater(ml: number, unit: WaterSettings['unit'], short = false) {
  if (unit === 'oz') return `${Math.round(ml / OZ)}${short ? '' : ' oz'}`
  if (ml >= 1000) return `${Math.round(ml / 10) / 100}${short ? '' : ' L'}`
  return `${Math.round(ml)}${short ? '' : ' ml'}`
}
export const toMl = (v: number, unit: WaterSettings['unit']) => (unit === 'oz' ? Math.round(v * OZ) : Math.round(v))

const dayStart = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
const mins = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

export function todayLogs(logs: WaterLog[], now = new Date()) {
  const s = dayStart(now)
  return logs.filter((l) => l.at >= s && l.at < s + 864e5).sort((a, b) => b.at - a.at)
}
export const total = (logs: WaterLog[]) => logs.reduce((s, l) => s + l.ml, 0)

/** where you should be by now (linear through your active hours) */
export function pace(w: WaterSettings, drunk: number, now = new Date()) {
  const start = mins(w.reminders.start)
  const end = Math.max(start + 60, mins(w.reminders.end))
  const t = now.getHours() * 60 + now.getMinutes()
  const frac = t <= start ? 0 : t >= end ? 1 : (t - start) / (end - start)
  const expected = Math.round(w.goal * frac)
  const diff = drunk - expected
  const status: 'done' | 'ahead' | 'on' | 'behind' = drunk >= w.goal ? 'done' : diff >= w.goal * 0.1 ? 'ahead' : diff >= -w.goal * 0.1 ? 'on' : 'behind'
  return { expected, diff, status }
}

/** last 7 days (oldest first) */
export function week(logs: WaterLog[], now = new Date()) {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now)
    d.setDate(d.getDate() - (6 - i))
    const s = dayStart(d)
    return { day: d, ml: total(logs.filter((l) => l.at >= s && l.at < s + 864e5)) }
  })
}

/** days in a row the goal was reached (today counts once it's reached) */
export function streak(logs: WaterLog[], goal: number, now = new Date()) {
  const byDay = new Map<number, number>()
  for (const l of logs) byDay.set(dayStart(new Date(l.at)), (byDay.get(dayStart(new Date(l.at))) ?? 0) + l.ml)
  let n = 0
  const d = new Date(now)
  if ((byDay.get(dayStart(d)) ?? 0) < goal) d.setDate(d.getDate() - 1) // today not done yet: count up to yesterday
  for (;;) {
    if ((byDay.get(dayStart(d)) ?? 0) >= goal) n++
    else break
    d.setDate(d.getDate() - 1)
  }
  return n
}

/** one short, useful tip for right now */
export function waterTip(w: WaterSettings, logs: WaterLog[], now = new Date()) {
  const today = todayLogs(logs, now)
  const drunk = total(today)
  const p = pace(w, drunk, now)
  const last = today[0]?.at
  const sinceMin = last ? Math.round((now.getTime() - last) / 60000) : null
  const h = now.getHours()
  const glass = w.sizes[0] ?? 250
  const left = Math.max(0, w.goal - drunk)
  if (p.status === 'done') return { icon: '🎉', text: `Goal reached! ${fmtWater(drunk, w.unit)} today. Keep sipping if it's hot or you work out.` }
  if (!drunk && h < 11) return { icon: '🌅', text: 'Start the day with a glass of water — it wakes you up better than coffee.' }
  if (p.status === 'behind') {
    const glasses = Math.ceil(-p.diff / glass)
    return { icon: '⏰', text: `You're ${fmtWater(-p.diff, w.unit)} behind. ${glasses === 1 ? 'One glass' : `${glasses} glasses`} now gets you back on track.` }
  }
  if (sinceMin != null && sinceMin >= 180) return { icon: '💧', text: `It's been ${Math.floor(sinceMin / 60)} h since your last drink. Time for a glass?` }
  if (w.hot) return { icon: '☀️', text: 'Hot day: add an extra glass, and drink before you feel thirsty.' }
  if (h >= 20 && left > 0) return { icon: '🌙', text: `${fmtWater(left, w.unit)} to go. Sip slowly — not all right before bed.` }
  if (p.status === 'ahead') return { icon: '🚀', text: `Ahead of pace — nice! ${fmtWater(left, w.unit)} to go.` }
  return { icon: '👍', text: `On track. ${fmtWater(left, w.unit)} to go today.` }
}

export async function drink(ml: number, at = Date.now()) {
  if (!(ml > 0 && ml <= 5000)) return
  await db.water.add({ ml: Math.round(ml), at })
}
export async function undoLast() {
  const last = await db.water.orderBy('at').last()
  if (last && Date.now() - last.at < 24 * 3600 * 1000) await db.water.delete(last.id!)
  return last
}

// ───────── reminders ─────────
/** reminder times between start and end */
export function slots(w: WaterSettings) {
  const out: { h: number; m: number }[] = []
  const end = mins(w.reminders.end)
  for (let t = mins(w.reminders.start); t <= end && out.length < 24; t += Math.max(30, w.reminders.every)) out.push({ h: Math.floor(t / 60), m: t % 60 })
  return out
}

const isNative = () => typeof window !== 'undefined' && !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
const BASE_ID = 7000

/** Phone apps: daily repeating notifications with "+250 ml / +500 ml" buttons (work while the app is closed) */
export async function scheduleWaterReminders(w: WaterSettings) {
  if (!isNative()) return
  const { LocalNotifications: LN } = await import('@capacitor/local-notifications')
  const pending = await LN.getPending().catch(() => ({ notifications: [] as { id: number }[] }))
  const mine = pending.notifications.filter((n) => n.id >= BASE_ID && n.id < BASE_ID + 100).map((n) => ({ id: n.id }))
  if (mine.length) await LN.cancel({ notifications: mine }).catch(() => {})
  const lv = await (await import('./notify')).waterLevel()
  if (!w.reminders.on || !lv.on) return
  const a = w.sizes[0] ?? 250
  const b = w.sizes[1] ?? 500
  await LN.registerActionTypes({
    types: [{ id: 'WATER', actions: [{ id: `drink:${a}`, title: `💧 +${fmtWater(a, w.unit)}` }, { id: `drink:${b}`, title: `💧 +${fmtWater(b, w.unit)}` }] }],
  }).catch(() => {})
  const lines = ['Time for a glass of water 💧', 'A quick sip keeps you sharp 🧠', 'Stay hydrated — tap to log it 💦', 'Water break! Your body says thanks 🙌']
  await LN.schedule({
    notifications: slots(w).map((s, i) => ({
      id: BASE_ID + i,
      title: 'Water reminder',
      body: lines[i % lines.length],
      actionTypeId: 'WATER',
      interruptionLevel: lv.level,
      channelId: lv.channelId,
      sound: lv.sound,
      schedule: { on: { hour: s.h, minute: s.m } },
      extra: { water: true },
    })),
  }).catch(() => {})
}

/** Phone apps: the "+250 ml" buttons on the reminder (and tapping it) */
export async function listenWaterActions(onOpen: () => void, onLogged: (ml: number) => void) {
  if (!isNative()) return () => {}
  const { LocalNotifications: LN } = await import('@capacitor/local-notifications')
  const h = await LN.addListener('localNotificationActionPerformed', async (e) => {
    if (!(e.notification.extra as { water?: boolean } | undefined)?.water) return
    const m = /^drink:(\d+)$/.exec(e.actionId)
    if (m) {
      await drink(Number(m[1]))
      onLogged(Number(m[1]))
    } else onOpen()
  })
  return () => h.remove()
}

/** Website / Windows app: remind while the app is open (smart: skips if you drank recently or reached the goal) */
export function dueWebReminder(w: WaterSettings, logs: WaterLog[], now = new Date()) {
  if (!w.reminders.on || isNative()) return false
  const t = now.getHours() * 60 + now.getMinutes()
  if (t < mins(w.reminders.start) || t > mins(w.reminders.end)) return false
  const today = todayLogs(logs, now)
  if (w.reminders.smart && total(today) >= w.goal) return false
  const last = Math.max(today[0]?.at ?? 0, Number(localStorage.getItem('water-reminded') ?? 0))
  if (now.getTime() - last < w.reminders.every * 60000) return false
  localStorage.setItem('water-reminded', String(now.getTime()))
  return true
}
