/**
 * Notification center: automatic, helpful notifications made ON the device from your own data
 * (nothing is sent anywhere), plus news the owner posts from the admin dashboard.
 * Each notice has a unique key, so the same reminder is never shown twice.
 */
import { db } from '../db'
import type { AppData } from '../store'
import type { Notice } from '../types'
import { authConfigured, firebaseApp } from './auth'
import { addEvery, budgetRange, budgetSpent, totals } from './finance'
import { dayKey, money, todayISO } from './format'
import { detectSubscriptions, goalSaved } from './insights'
import { curText, myDueDebts, summarizeAll } from './ledger'
import { notify } from './data'
import { syncQuiet } from './sync'

type NewNotice = Omit<Notice, 'id' | 'read' | 'at'> & { at?: number }

/** Adds a notice once (by key). Also shows a system notification if allowed. Returns true if new. */
export async function addNotice(n: NewNotice, opts: { system?: boolean } = {}) {
  try {
    if (await db.notices.where('key').equals(n.key).count()) return false
    // made while a sync merges your records in (signing in again, a new phone): it's about old data,
    // so it goes into the list quietly — no alert, no unread badge
    if (syncQuiet()) {
      await db.notices.add({ ...n, at: n.at ?? Date.now(), read: 1 })
      return true
    }
    await db.notices.add({ ...n, at: n.at ?? Date.now(), read: 0 })
  } catch {
    return false // unique key race: already added
  }
  if (opts.system) {
    const kind = ({ budget: 'budgets', bill: 'bills', friend: 'friends', goal: 'goals', summary: 'summary', reminder: 'daily', news: 'news', tip: 'news', welcome: 'news' } as const)[n.kind] ?? 'news'
    // on phones, bills / friends / daily / weekly are already scheduled to arrive on time (notify.ts) → no double alert
    const native = typeof window !== 'undefined' && !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
    if (!(native && ['bills', 'friends', 'daily', 'summary'].includes(kind))) notify(n.title, n.body, kind)
  }
  // keep the list small
  const n2 = await db.notices.count()
  if (n2 > 120) {
    const old = await db.notices.orderBy('at').limit(n2 - 120).primaryKeys()
    await db.notices.bulkDelete(old)
  }
  return true
}

export const markRead = (id: number) => db.notices.update(id, { read: 1 })
export const markAllRead = () => db.notices.where('read').equals(0).modify({ read: 1 })
export const clearNotices = () => db.notices.clear()

function weekKey(d = new Date()) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const day = t.getUTCDay() || 7
  t.setUTCDate(t.getUTCDate() + 4 - day)
  const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1))
  return `${t.getUTCFullYear()}-W${Math.ceil(((t.getTime() - y.getTime()) / 86400000 + 1) / 7)}`
}

let running = false
/** Looks at your data and adds any reminders that are due now. Cheap: safe to call often. */
export async function runAutoNotices(d: AppData) {
  if (running || d.settings.autoNotices === false) return
  running = true
  try {
    const now = new Date()
    const today = dayKey(todayISO())
    const firstOpen = Number(d.settings.firstOpen ?? Date.now())
    const ageDays = (Date.now() - firstOpen) / 86400000

    // 1) welcome
    await addNotice({
      key: 'welcome',
      kind: 'welcome',
      icon: '👋',
      title: 'Welcome to Money Note',
      body: 'Add your first transaction with the + button. Then set your daily spending so you always know what is safe to spend.',
      action: { safeSetup: true },
      at: firstOpen,
    })

    // 2) Safe-to-Spend not set up after a day
    if (!d.settings.safeSetupDone && ageDays > 1)
      await addNotice({ key: 'safe-setup', kind: 'tip', icon: '💡', title: 'Know what you can spend today', body: 'Set your spending money once (10 seconds). Money Note then shows a daily safe-to-spend number.', action: { safeSetup: true } }, { system: true })

    // 3) nothing recorded today (evening)
    const todays = d.txs.filter((x) => dayKey(x.date) === today)
    if (now.getHours() >= 20 && !todays.length && d.txs.length > 0)
      await addNotice({ key: 'log-' + today, kind: 'reminder', icon: '📝', title: 'Anything to record today?', body: "Add today's spending now, it takes a few seconds and keeps your numbers right.", action: { tab: 'tracking' } }, { system: !!d.settings.dailyReminder })

    // 4) budgets at 80% / over
    for (const b of d.budgets) {
      const range = budgetRange(b, now, Number(d.settings.weekStart ?? 1))
      if (b.timing === 'project' && range[1].getTime() < Date.now()) continue
      const spent = budgetSpent(b, d.txs, range)
      if (!b.amount) continue
      const pct = spent / b.amount
      const pk = dayKey(range[0].toISOString())
      if (pct >= 1)
        await addNotice({ key: `budget-over-${b.id}-${pk}`, kind: 'budget', icon: '🚨', title: `${b.name} budget is used up`, body: `You spent ${money(spent)} of ${money(b.amount)}. Try to hold back for the rest of the ${b.period === 'weekly' ? 'week' : b.period === 'monthly' ? 'month' : 'year'}.`, action: { tab: 'budgets' } }, { system: true })
      else if (pct >= 0.8)
        await addNotice({ key: `budget-80-${b.id}-${pk}`, kind: 'budget', icon: '⚠️', title: `${b.name}: ${Math.round(pct * 100)}% used`, body: `${money(b.amount - spent)} left in this budget.`, action: { tab: 'budgets' } }, { system: true })
    }

    // 5) bills (planned) due today or tomorrow
    const tomorrow = addEvery(today, 'day')
    for (const p of d.planned) {
      if (!p.active || p.type === 'income') continue
      if (p.next === today || p.next === tomorrow)
        await addNotice({ key: `bill-${p.id}-${p.next}`, kind: 'bill', icon: '🧾', title: `${p.note || 'Payment'} ${p.next === today ? 'today' : 'tomorrow'}`, body: `${money(p.amount)} is due ${p.next === today ? 'today' : 'tomorrow'}.`, action: { route: 'planned' } }, { system: true })
    }

    // 6) subscriptions renewing within 24h
    for (const s of detectSubscriptions(d.txs))
      if (s.dueInHours > 0 && s.dueInHours <= 24)
        await addNotice({ key: `sub-${s.key}-${s.next}`, kind: 'bill', icon: '🔁', title: `${s.name} renews tomorrow`, body: `About ${money(s.amount)} will be charged. Cancel it today if you don't use it.`, action: { route: 'subscriptions' } })

    // 7) friends: money due / overdue
    for (const x of myDueDebts(d.people, d.debts))
      if (x.date <= tomorrow)
        await addNotice({ key: `owe-${x.name}-${x.date}`, kind: 'friend', icon: '🤝', title: x.date < today ? `${x.name} (overdue)` : x.name, body: `${money(x.amount)} ${x.date < today ? 'was due' : 'is due'} ${x.date === today ? 'today' : x.date === tomorrow ? 'tomorrow' : 'on ' + x.date}.`, action: { tab: 'friends' } }, { system: true })
    const due = d.debts.filter((x) => x.kind === 'gave' && x.dueDate && x.dueDate < today)
    if (due.length) {
      const sum = summarizeAll(d.people, d.debts)
      if (sum.get > 0) await addNotice({ key: `collect-${weekKey()}`, kind: 'friend', icon: '💸', title: 'Friends owe you money', body: `${sum.mixed ? curText(sum.byCur.map((t) => ({ cur: t.cur, v: t.get }))) : money(sum.get)} in total. Send a friendly reminder from the Friends tab.`, action: { tab: 'friends' } })
    }

    // 8) goals reached
    for (const g of d.goals)
      if (!g.done && g.target > 0 && goalSaved(g, d.txs) >= g.target)
        await addNotice({ key: `goal-${g.id}`, kind: 'goal', icon: '🎉', title: `Goal reached: ${g.name}`, body: `You saved ${money(g.target)}. Amazing work!`, action: { route: 'goals' } }, { system: true })

    // 9) captured bank messages waiting
    if (d.inbox.length)
      await addNotice({ key: `inbox-${today}`, kind: 'reminder', icon: '⚡', title: `${d.inbox.length} bank message${d.inbox.length > 1 ? 's' : ''} to sort`, body: 'Tap to choose what each one was for.', action: { route: 'inbox' } })

    // 10) weekly summary (from the 2nd week on)
    if (ageDays > 7) {
      const end = new Date(now)
      end.setHours(0, 0, 0, 0)
      end.setDate(end.getDate() - ((end.getDay() + 6) % 7)) // this Monday
      const start = new Date(end)
      start.setDate(start.getDate() - 7)
      const prevStart = new Date(start)
      prevStart.setDate(prevStart.getDate() - 7)
      const inR = (a: Date, b: Date) => d.txs.filter((x) => new Date(x.date) >= a && new Date(x.date) < b)
      const last = totals(inR(start, end)).expense
      const before = totals(inR(prevStart, start)).expense
      if (last > 0) {
        const diff = before > 0 ? Math.round(((last - before) / before) * 100) : 0
        await addNotice({ key: `week-${weekKey()}`, kind: 'summary', icon: '📊', title: 'Your week in money', body: `You spent ${money(last)} last week${before > 0 ? ` (${diff > 0 ? '+' : ''}${diff}% vs the week before)` : ''}.`, action: { tab: 'overview' } })
      }
    }

    // 11) monthly recap on the first days of a month
    if (now.getDate() <= 3 && ageDays > 20) {
      const pm = new Date(now.getFullYear(), now.getMonth() - 1, 1)
      const key = `${pm.getFullYear()}-${String(pm.getMonth() + 1).padStart(2, '0')}`
      const t = totals(d.txs.filter((x) => x.date.startsWith(key)))
      if (t.count)
        await addNotice({ key: `month-${key}`, kind: 'summary', icon: '🗓️', title: `${pm.toLocaleString('en-US', { month: 'long' })} recap`, body: `Income ${money(t.income)} · expenses ${money(t.expense)} · ${t.income - t.expense >= 0 ? 'saved' : 'overspent'} ${money(Math.abs(t.income - t.expense))}.`, action: { tab: 'overview' } })
    }

    // 12) backup reminder (once a month, when there is real data and no cloud backup)
    if (d.txs.length >= 30 && !d.settings.vault && ageDays > 14)
      await addNotice({ key: `backup-${today.slice(0, 7)}`, kind: 'tip', icon: '🛟', title: 'Back up your data', body: 'Your money data lives on this device. Turn on encrypted cloud backup or save a backup file.', action: { route: 'data' } })
  } finally {
    running = false
  }
}

/** News posted by the owner (Admin → Notifications). Public, no personal data. */
export async function syncAdminNotices() {
  if (!authConfigured) return
  try {
    const [app, m] = await Promise.all([firebaseApp(), import('firebase/firestore')])
    const store = m.getFirestore(app)
    // single-field order only (no composite index needed); inactive ones are skipped here
    const snap = await m.getDocs(m.query(m.collection(store, 'notices'), m.orderBy('at', 'desc'), m.limit(30)))
    for (const doc of snap.docs) {
      const x = doc.data() as { title: string; body: string; icon?: string; url?: string; active?: boolean; at?: { toMillis?: () => number } }
      if (x.active === false || !x.title) continue
      await addNotice({ key: 'admin-' + doc.id, kind: 'news', icon: x.icon || '📣', title: x.title, body: x.body, at: x.at?.toMillis?.() ?? Date.now(), action: x.url ? { url: x.url } : undefined }, { system: true })
    }
  } catch {
    /* offline */
  }
}
