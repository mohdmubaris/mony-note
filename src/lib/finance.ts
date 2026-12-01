import type { Budget, Transaction, TxType } from '../types'

export interface Totals {
  income: number
  expense: number
  deposit: number
  withdrawal: number
  saving: number
  balance: number
  count: number
}

export function emptyTotals(): Totals {
  return { income: 0, expense: 0, deposit: 0, withdrawal: 0, saving: 0, balance: 0, count: 0 }
}

const SIGN: Record<TxType, number> = { income: 1, deposit: 1, expense: -1, withdrawal: -1, saving: -1, transfer: 0 }

/**
 * Sum transactions.
 * - `accountId` given: transfers in/out of that account count toward its balance.
 * - "all accounts": transfers cancel out, except money moving to/from an account in
 *   `outside` (accounts not counted in the total balance, e.g. a credit card), and
 *   money on those accounts doesn't change the total balance (it still counts as spending).
 * - A transfer marked `asExpense` also counts as spending for the account it left.
 */
export function totals(txs: Transaction[], accountId?: number, outside?: Set<number>): Totals {
  const t = emptyTotals()
  const counted = (id?: number) => id != null && !outside?.has(id)
  for (const x of txs) {
    t.count++
    if (x.type === 'transfer') {
      if (accountId != null) {
        if (x.accountId === accountId) t.balance -= x.amount
        if (x.toAccountId === accountId) t.balance += x.amount
        if (x.asExpense && x.accountId === accountId) t.expense += x.amount
      } else {
        if (outside?.size) t.balance += (counted(x.toAccountId) ? x.amount : 0) - (counted(x.accountId) ? x.amount : 0)
        if (x.asExpense) t.expense += x.amount
      }
      continue
    }
    t[x.type] += x.amount
    if (accountId != null || counted(x.accountId) || !outside?.size) t.balance += SIGN[x.type] * x.amount
  }
  return t
}

/** Signed effect of one transaction on the viewed account(s) */
export function signedAmount(x: Transaction, accountId?: number) {
  if (x.type === 'transfer') {
    if (accountId != null) {
      if (x.toAccountId === accountId) return x.amount
      if (x.accountId === accountId) return -x.amount
    }
    return x.asExpense ? -x.amount : 0
  }
  return SIGN[x.type] * x.amount
}

export function periodRange(period: Budget['period'], ref = new Date(), weekStart = 1): [Date, Date] {
  const start = new Date(ref)
  start.setHours(0, 0, 0, 0)
  let end: Date
  if (period === 'daily') {
    end = new Date(start)
    end.setDate(start.getDate() + 1)
  } else if (period === 'weekly') {
    const diff = (start.getDay() - weekStart + 7) % 7
    start.setDate(start.getDate() - diff)
    end = new Date(start)
    end.setDate(start.getDate() + 7)
  } else if (period === 'monthly') {
    start.setDate(1)
    end = new Date(start.getFullYear(), start.getMonth() + 1, 1)
  } else {
    start.setMonth(0, 1)
    end = new Date(start.getFullYear() + 1, 0, 1)
  }
  return [start, end]
}

/** The time window a budget counts: its current period, or the project's start → end */
export function budgetRange(b: Pick<Budget, 'period' | 'timing' | 'start' | 'end'>, ref = new Date(), weekStart = 1): [Date, Date] {
  if (b.timing === 'project' && b.start && b.end) {
    const s = new Date(b.start + 'T00:00')
    const e = new Date(b.end + 'T00:00')
    e.setDate(e.getDate() + 1)
    return [s, e]
  }
  return periodRange(b.period, ref, weekStart)
}

export function budgetPeriodLabel(b: Pick<Budget, 'period' | 'timing' | 'start' | 'end'>) {
  if (b.timing === 'project' && b.start && b.end) {
    const f = (x: string) => new Date(x + 'T00:00').toLocaleDateString('en-US', { day: 'numeric', month: 'short' })
    return `Project · ${f(b.start)} – ${f(b.end)}`
  }
  return b.period[0].toUpperCase() + b.period.slice(1)
}

export function previousRange(period: Budget['period'], ref = new Date()): [Date, Date] {
  const [s] = periodRange(period, ref)
  const prev = new Date(s)
  prev.setDate(prev.getDate() - 1)
  return periodRange(period, prev)
}

export function inRange(iso: string, [s, e]: [Date, Date]) {
  const t = new Date(iso).getTime()
  return t >= s.getTime() && t < e.getTime()
}

export function budgetSpent(b: Budget, txs: Transaction[], range: [Date, Date]) {
  let spent = 0
  for (const x of txs) {
    if (x.type !== 'expense') continue
    if (!inRange(x.date, range)) continue
    if (b.accountId != null && x.accountId !== b.accountId) continue
    if (b.categoryIds.length && (x.categoryId == null || !b.categoryIds.includes(x.categoryId))) continue
    spent += x.amount
  }
  return spent
}

/** How much you can spend per day for the rest of the period */
export function recommendedDaily(left: number, range: [Date, Date]) {
  const now = new Date()
  const msLeft = range[1].getTime() - Math.max(now.getTime(), range[0].getTime())
  const days = Math.max(1, Math.ceil(msLeft / 86400000))
  return Math.max(0, left / days)
}

export function addEvery(dateKey: string, every: 'day' | 'week' | 'month' | 'year') {
  const d = new Date(dateKey + 'T00:00')
  if (every === 'day') d.setDate(d.getDate() + 1)
  if (every === 'week') d.setDate(d.getDate() + 7)
  if (every === 'month') d.setMonth(d.getMonth() + 1)
  if (every === 'year') d.setFullYear(d.getFullYear() + 1)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
