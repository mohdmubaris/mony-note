// Bills, subscriptions & card payments: one place for everything that repeats.
// Stored as Planned items (so auto-record, Safe-to-Spend and sync keep working), with a few extra fields.
import { db } from '../db'
import type { Account, BillKind, Category, Planned, Transaction } from '../types'
import { accountBalance } from './insights'
import { addEvery } from './finance'
import { dayKey, todayISO } from './format'

export const BILL_KINDS: { kind: BillKind; label: string; emoji: string }[] = [
  { kind: 'subscription', label: 'Subscriptions', emoji: '📺' },
  { kind: 'card', label: 'Credit cards', emoji: '💳' },
  { kind: 'bill', label: 'Bills', emoji: '🧾' },
  { kind: 'rent', label: 'Rent', emoji: '🔑' },
  { kind: 'loan', label: 'Loans & EMI', emoji: '🏦' },
  { kind: 'income', label: 'Income', emoji: '💵' },
]

export interface BillTemplate {
  name: string
  emoji: string
  kind: BillKind
  every: Planned['every']
  /** default category name */
  cat?: string
  /** amount changes each time (card statement, electricity) */
  varies?: boolean
  /** recorded by itself on the due date */
  auto?: boolean
}

/** one tap fills the form */
export const TEMPLATES: BillTemplate[] = [
  { name: 'Credit card bill', emoji: '💳', kind: 'card', every: 'month', cat: 'Bills', varies: true },
  { name: 'Netflix', emoji: '🎬', kind: 'subscription', every: 'month', cat: 'Entertainment', auto: true },
  { name: 'Spotify', emoji: '🎵', kind: 'subscription', every: 'month', cat: 'Entertainment', auto: true },
  { name: 'YouTube Premium', emoji: '▶️', kind: 'subscription', every: 'month', cat: 'Entertainment', auto: true },
  { name: 'iCloud+', emoji: '☁️', kind: 'subscription', every: 'month', cat: 'Electronics', auto: true },
  { name: 'Amazon Prime', emoji: '📦', kind: 'subscription', every: 'year', cat: 'Shopping', auto: true },
  { name: 'ChatGPT / AI', emoji: '🤖', kind: 'subscription', every: 'month', cat: 'Electronics', auto: true },
  { name: 'Gym', emoji: '🏋️', kind: 'subscription', every: 'month', cat: 'Sport', auto: true },
  { name: 'Rent', emoji: '🔑', kind: 'rent', every: 'month', cat: 'Rent' },
  { name: 'Phone', emoji: '📱', kind: 'bill', every: 'month', cat: 'Mobile', varies: true },
  { name: 'Internet', emoji: '🌐', kind: 'bill', every: 'month', cat: 'Bills' },
  { name: 'Electricity & water', emoji: '💡', kind: 'bill', every: 'month', cat: 'Electricity', varies: true },
  { name: 'Insurance', emoji: '🛡️', kind: 'bill', every: 'year', cat: 'Insurance' },
  { name: 'Loan / EMI', emoji: '🏦', kind: 'loan', every: 'month', cat: 'EMI & Loans', auto: true },
  { name: 'School fees', emoji: '🎓', kind: 'bill', every: 'month', cat: 'Education' },
  { name: 'Salary', emoji: '💵', kind: 'income', every: 'month', cat: 'Salary', auto: true },
]

export const REMIND_CHOICES: { d: number; label: string }[] = [
  { d: 0, label: 'On the day' },
  { d: 1, label: '1 day before' },
  { d: 3, label: '3 days before' },
  { d: 7, label: '1 week before' },
]

export function kindOfBill(p: Pick<Planned, 'kind' | 'type'>): BillKind {
  if (p.kind) return p.kind
  return p.type === 'income' || p.type === 'deposit' ? 'income' : 'bill'
}

export function defaultRemind(kind: BillKind): number[] {
  switch (kind) {
    case 'card':
      return [3, 0]
    case 'rent':
    case 'loan':
      return [3, 0]
    case 'subscription':
      return [1]
    case 'income':
      return [0]
    default:
      return [1, 0]
  }
}
export const remindOf = (p: Planned) => (p.remind?.length ? p.remind : defaultRemind(kindOfBill(p)))

export function emojiOf(p: Planned, cats?: Map<number, Category>) {
  if (p.emoji) return p.emoji
  const c = p.categoryId != null ? cats?.get(p.categoryId) : undefined
  return c?.emoji ?? BILL_KINDS.find((k) => k.kind === kindOfBill(p))?.emoji ?? '🧾'
}
export const nameOf = (p: Planned, cats?: Map<number, Category>) => p.note || (p.categoryId != null ? cats?.get(p.categoryId)?.name : undefined) || 'Payment'

/** whole days from today to the due date (negative = overdue) */
export function daysUntil(next: string, today = dayKey(todayISO())) {
  const a = new Date(today + 'T00:00').getTime()
  const b = new Date(next + 'T00:00').getTime()
  return Math.round((b - a) / 864e5)
}

export function dueLabel(days: number, next: string) {
  if (days < -1) return `${-days} days overdue`
  if (days === -1) return 'Overdue since yesterday'
  if (days === 0) return 'Due today'
  if (days === 1) return 'Tomorrow'
  if (days < 7) return `In ${days} days`
  return new Date(next + 'T00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}
export const dueTone = (days: number) => (days < 0 ? 'bad' : days <= 2 ? 'warn' : 'ok')

/** active items, soonest first, within `days` days (overdue included) */
export function upcoming(planned: Planned[], days = 30, today = dayKey(todayISO())) {
  return planned
    .filter((p) => p.active)
    .map((p) => ({ p, days: daysUntil(p.next, today) }))
    .filter((x) => x.days <= days)
    .sort((a, b) => a.days - b.days || b.p.amount - a.p.amount)
}

/** what repeating spending costs per month */
export function monthlyCost(planned: Planned[], only?: BillKind) {
  const per = { day: 30.44, week: 4.345, month: 1, year: 1 / 12 } as const
  return planned
    .filter((p) => p.active && p.type !== 'income' && p.type !== 'deposit' && (!only || kindOfBill(p) === only))
    .reduce((s, p) => s + p.amount * per[p.every], 0)
}

/** next due date, keeping the same day of the month (31st → 30th/28th, then back to 31st) */
export function nextDue(p: Pick<Planned, 'next' | 'every' | 'day'>) {
  if (p.every !== 'month' && p.every !== 'year') return addEvery(p.next, p.every)
  const d = new Date(p.next + 'T00:00')
  const want = p.day ?? d.getDate()
  const y = d.getFullYear() + (p.every === 'year' ? 1 : 0)
  const m = d.getMonth() + (p.every === 'month' ? 1 : 0)
  const last = new Date(y, m + 1, 0).getDate()
  const out = new Date(y, m, Math.min(want, last))
  const z = (n: number) => String(n).padStart(2, '0')
  return `${out.getFullYear()}-${z(out.getMonth() + 1)}-${z(out.getDate())}`
}

// ───── credit cards: what you owe right now ─────
/** a card's balance below zero = what you have to pay */
export function cardOwed(card: Account, txs: Transaction[]) {
  return Math.max(0, -accountBalance(card, txs))
}
export function cardsToPay(accounts: Account[], txs: Transaction[]) {
  const list = accounts.filter((a) => a.kind === 'card' && !a.archived).map((a) => ({ account: a, owed: cardOwed(a, txs) }))
  return { list, total: list.reduce((s, x) => s + x.owed, 0) }
}

// ───── loans: how much is left ─────
export function loanLeft(p: Planned) {
  if (!p.total) return null
  const paid = Math.min(p.total, p.paidSoFar ?? 0)
  const left = Math.max(0, p.total - paid)
  return { paid, left, pct: p.total ? paid / p.total : 0, payments: p.amount > 0 ? Math.ceil(left / p.amount) : 0 }
}
export function loansLeft(planned: Planned[]) {
  return planned.filter((p) => p.active && kindOfBill(p) === 'loan' && p.total).reduce((s, p) => s + (loanLeft(p)?.left ?? 0), 0)
}
/** after a loan payment: add it to "paid so far"; a fully repaid loan stops */
export function loanAfterPayment(p: Planned, amount: number): Partial<Planned> {
  if (kindOfBill(p) !== 'loan' || !p.total) return {}
  const paidSoFar = Math.min(p.total, (p.paidSoFar ?? 0) + amount)
  return paidSoFar >= p.total - 0.005 ? { paidSoFar, active: false } : { paidSoFar }
}

/** "Paid": records it (a card payment moves money to the card) and moves to the next date */
export async function markPaid(p: Planned, amount = p.amount) {
  const card = kindOfBill(p) === 'card' && p.cardId != null && p.cardId !== p.accountId
  await db.transactions.add({
    type: card ? 'transfer' : p.type,
    amount,
    date: `${dayKey(todayISO())}T${new Date().toTimeString().slice(0, 5)}`,
    categoryId: card ? undefined : p.categoryId,
    accountId: p.accountId,
    toAccountId: card ? p.cardId : undefined,
    note: p.note,
    source: 'planned',
    createdAt: Date.now(),
  })
  await db.planned.update(p.id!, { next: nextDue(p), trial: false, ...loanAfterPayment(p, amount) })
}

/** skip this time (e.g. a cancelled month) */
export async function skipOnce(p: Planned) {
  await db.planned.update(p.id!, { next: nextDue(p) })
}

/** reminder texts for one item: when (days before) + title + body */
export function reminderTexts(p: Planned, money: (n: number) => string, cats?: Map<number, Category>, owed?: number) {
  const kind = kindOfBill(p)
  const name = nameOf(p, cats)
  const amt = kind === 'card' && owed ? money(owed) : p.varies ? 'the statement amount' : money(p.amount)
  const loan = loanLeft(p)
  return remindOf(p).map((before) => {
    const when = before === 0 ? 'today' : before === 1 ? 'tomorrow' : `in ${before} days`
    let title: string
    let body: string
    if (p.trial) {
      title = `${name} free trial ends ${when}`
      body = `Cancel before then if you don't want to pay ${amt}.`
    } else if (kind === 'card') {
      title = `💳 ${name} payment due ${when}`
      body = `Pay ${amt} on time to avoid late fees and interest.`
    } else if (kind === 'loan' && loan) {
      title = `🏦 ${name} payment due ${when}`
      body = `${money(p.amount)} — ${money(loan.left)} left to repay (${loan.payments} payment${loan.payments === 1 ? '' : 's'}).`
    } else if (kind === 'subscription') {
      title = `${name} renews ${when}`
      body = `${money(p.amount)} will be charged${p.auto ? ' and recorded for you' : ''}.`
    } else if (kind === 'income') {
      title = `${name} expected ${when}`
      body = `${money(p.amount)}${p.auto ? ' will be recorded automatically.' : '.'}`
    } else {
      title = `${name} due ${when}`
      body = `${amt}${p.auto ? ' — recorded automatically.' : ' — tap to mark it paid.'}`
    }
    return { before, title, body }
  })
}
