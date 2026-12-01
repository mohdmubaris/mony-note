import type { Account, Goal, Planned, Transaction } from '../types'
import { addEvery, totals } from './finance'
import { dayKey, toLocalISO, todayISO } from './format'
import { merchantKey } from './parser'

export function accountBalance(a: Account, txs: Transaction[]) {
  const mine = txs.filter((x) => x.accountId === a.id || x.toAccountId === a.id)
  return a.openingBalance + totals(mine, a.id).balance
}

/** accounts left out of "my total balance" (Account → Count in my total balance: off) */
export function outsideBalance(accounts: Account[]) {
  return new Set(accounts.filter((a) => a.inBalance === false).map((a) => a.id!))
}

/** my total balance: every live account that is counted in it */
export function totalBalance(accounts: Account[], txs: Transaction[]) {
  return accounts.filter((a) => !a.archived && a.inBalance !== false).reduce((s, a) => s + accountBalance(a, txs), 0)
}

export function goalSaved(g: Goal, txs: Transaction[]) {
  let s = 0
  for (const x of txs) if (x.goalId === g.id) s += x.type === 'withdrawal' ? -x.amount : x.type === 'saving' ? x.amount : 0
  return s
}

// ───────────────────────── Subscription & recurring leak detector ─────────────────────────

export interface Subscription {
  key: string
  name: string
  amount: number
  every: 'week' | 'month' | 'year'
  last: string
  next: string
  count: number
  categoryId?: number
  accountId: number
  /** total paid so far */
  paid: number
  yearly: number
  dueInHours: number
}

const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y)
  return s[Math.floor(s.length / 2)]
}

/** Finds charges that repeat on a weekly / monthly / yearly rhythm with a similar amount */
export function detectSubscriptions(txs: Transaction[]): Subscription[] {
  const groups = new Map<string, Transaction[]>()
  for (const x of txs) {
    if (x.type !== 'expense') continue
    const k = merchantKey(x.merchant || x.note) || (x.categoryId != null ? `c${x.categoryId}-${Math.round(x.amount)}` : '')
    if (!k) continue
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k)!.push(x)
  }
  const out: Subscription[] = []
  for (const [key, list] of groups) {
    if (list.length < 2) continue
    list.sort((a, b) => a.date.localeCompare(b.date))
    const amounts = list.map((x) => x.amount)
    const med = median(amounts)
    const similar = list.filter((x) => Math.abs(x.amount - med) <= Math.max(1, med * 0.12))
    if (similar.length < 2) continue
    const gaps: number[] = []
    for (let i = 1; i < similar.length; i++) {
      gaps.push((new Date(similar[i].date).getTime() - new Date(similar[i - 1].date).getTime()) / 86400000)
    }
    const g = median(gaps)
    let every: Subscription['every'] | null = null
    if (g >= 6 && g <= 8) every = 'week'
    else if (g >= 26 && g <= 35) every = 'month'
    else if (g >= 355 && g <= 375) every = 'year'
    if (!every) continue
    // most gaps must agree with the rhythm
    const ok = gaps.filter((x) => Math.abs(x - g) <= (every === 'week' ? 2 : every === 'month' ? 5 : 12)).length
    if (ok < Math.ceil(gaps.length * 0.6)) continue
    const last = similar[similar.length - 1]
    let next = addEvery(dayKey(last.date), every)
    const today = dayKey(todayISO())
    // if it's overdue by a lot it was probably cancelled
    if (next < today) {
      const overdue = (new Date(today).getTime() - new Date(next).getTime()) / 86400000
      if (overdue > (every === 'week' ? 4 : every === 'month' ? 10 : 30)) continue
    }
    while (next < today) next = addEvery(next, every)
    const dueInHours = (new Date(next + 'T09:00').getTime() - Date.now()) / 3600000
    out.push({
      key,
      name: last.merchant || last.note || 'Recurring charge',
      amount: last.amount,
      every,
      last: last.date,
      next,
      count: similar.length,
      categoryId: last.categoryId,
      accountId: last.accountId,
      paid: similar.reduce((s, x) => s + x.amount, 0),
      yearly: last.amount * (every === 'week' ? 52 : every === 'month' ? 12 : 1),
      dueInHours,
    })
  }
  return out.sort((a, b) => a.next.localeCompare(b.next))
}

// ───────────────────────── Safe-to-Spend daily pulse ─────────────────────────

/** How the user wants their daily number worked out (Settings → Safe-to-Spend) */
export type SafeLevel = 'saver' | 'normal' | 'above' | 'extreme'
export interface SafePlan {
  /** auto = from your balances · monthly = "this month I can spend X" · daily = fixed amount per day */
  mode: 'auto' | 'monthly' | 'daily'
  amount?: number
  level: SafeLevel
}
export const SAFE_LEVELS: { id: SafeLevel; label: string; emoji: string; factor: number; hint: string }[] = [
  { id: 'saver', label: 'Saver', emoji: '🐢', factor: 0.8, hint: 'Spend 20% less, save the rest' },
  { id: 'normal', label: 'Normal', emoji: '🙂', factor: 1, hint: 'Your plan exactly' },
  { id: 'above', label: 'Above normal', emoji: '🛍️', factor: 1.2, hint: '20% more room each day' },
  { id: 'extreme', label: 'Extreme', emoji: '🔥', factor: 1.5, hint: '50% more. Use for special weeks' },
]
export const DEFAULT_SAFE_PLAN: SafePlan = { mode: 'auto', level: 'normal' }

export interface SafeToSpend {
  plan: SafePlan
  spentThisMonth: number
  spendable: number
  upcomingBills: number
  goalReserve: number
  safeThisMonth: number
  perDay: number
  leftToday: number
  spentToday: number
  daysLeft: number
  bills: { name: string; amount: number; date: string }[]
  status: 'good' | 'tight' | 'over'
}

export function safeToSpend(
  accounts: Account[],
  txs: Transaction[],
  planned: Planned[],
  goals: Goal[],
  subs: Subscription[],
  /** money I owe friends with a due date (Friends ledger) */
  owed: { name: string; amount: number; date: string }[] = [],
  planIn?: Partial<SafePlan> | null,
): SafeToSpend {
  const plan: SafePlan = { ...DEFAULT_SAFE_PLAN, ...(planIn ?? {}) }
  const factor = SAFE_LEVELS.find((l) => l.id === plan.level)?.factor ?? 1
  const now = new Date()
  const today = dayKey(todayISO())
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0)
  const endKey = toLocalISO(monthEnd).slice(0, 10)
  const daysLeft = monthEnd.getDate() - now.getDate() + 1

  const spendable = accounts
    .filter((a) => !a.archived && !a.excludeFromSpendable && a.kind !== 'savings')
    .reduce((s, a) => s + accountBalance(a, txs), 0)

  const bills: SafeToSpend['bills'] = []
  for (const p of planned) {
    if (!p.active || !['expense', 'withdrawal', 'saving'].includes(p.type)) continue
    let d = p.next
    let guard = 0
    while (d <= endKey && guard++ < 40) {
      if (d >= today) bills.push({ name: p.note || 'Planned', amount: p.amount, date: d })
      d = addEvery(d, p.every)
    }
  }
  for (const s of subs) {
    if (s.next > endKey || s.next < today) continue
    const dup = bills.some((b) => Math.abs(b.amount - s.amount) < 0.5 && b.date === s.next)
    if (!dup) bills.push({ name: s.name, amount: s.amount, date: s.next })
  }
  // paying friends back (overdue ones count as due today)
  for (const o of owed) if (o.date <= endKey) bills.push({ name: o.name, amount: o.amount, date: o.date < today ? today : o.date })
  const upcomingBills = bills.reduce((s, b) => s + b.amount, 0)

  let goalReserve = 0
  for (const g of goals) {
    if (g.done || !g.deadline) continue
    const left = g.target - goalSaved(g, txs)
    if (left <= 0) continue
    const dl = new Date(g.deadline + 'T00:00')
    const months = Math.max(1, (dl.getFullYear() - now.getFullYear()) * 12 + dl.getMonth() - now.getMonth() + 1)
    // only reserve what's still needed this month
    const savedThisMonth = txs
      .filter((x) => x.goalId === g.id && x.type === 'saving' && x.date.slice(0, 7) === today.slice(0, 7))
      .reduce((s, x) => s + x.amount, 0)
    goalReserve += Math.max(0, left / months - savedThisMonth)
  }

  const spentToday = txs
    .filter((x) => x.type === 'expense' && dayKey(x.date) === today)
    .reduce((s, x) => s + x.amount, 0)

  const month = today.slice(0, 7)
  const spentThisMonth = txs.filter((x) => x.type === 'expense' && x.date.slice(0, 7) === month).reduce((s, x) => s + x.amount, 0)

  let safeThisMonth: number
  let perDay: number
  if (plan.mode === 'daily' && plan.amount && plan.amount > 0) {
    perDay = plan.amount * factor
    safeThisMonth = perDay * daysLeft - spentToday
  } else if (plan.mode === 'monthly' && plan.amount && plan.amount > 0) {
    // "This month I can spend X": what's left before today, spread over the days left
    const before = spentThisMonth - spentToday
    safeThisMonth = plan.amount * factor - spentThisMonth
    perDay = Math.max(0, (plan.amount * factor - before) / daysLeft)
  } else {
    safeThisMonth = spendable - upcomingBills - goalReserve
    perDay = Math.max(0, ((safeThisMonth + spentToday) / daysLeft) * factor)
  }
  const leftToday = perDay - spentToday
  const status = safeThisMonth <= 0 || leftToday < 0 ? 'over' : leftToday < perDay * 0.35 ? 'tight' : 'good'
  return {
    plan,
    spentThisMonth,
    spendable,
    upcomingBills,
    goalReserve,
    safeThisMonth,
    perDay,
    leftToday,
    spentToday,
    daysLeft,
    bills: bills.sort((a, b) => a.date.localeCompare(b.date)),
    status,
  }
}
