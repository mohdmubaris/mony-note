/**
 * Friends ledger: who owes whom.
 * balance > 0 → the friend owes me · balance < 0 → I owe the friend.
 * Repayments are matched to the oldest open amounts first (FIFO), so due dates and
 * overdue amounts stay correct even with many partial payments.
 */
import { db } from '../db'
import type { Debt, Person } from '../types'
import { dayKey, getCurrency, num, todayISO, toLocalISO } from './format'

export interface OpenItem {
  debt: Debt
  left: number
}

export interface PersonSummary {
  person: Person
  balance: number
  /** open (not yet repaid) amounts in the direction of the balance, oldest first */
  open: OpenItem[]
  nextDue?: string
  overdue: number
  lastActivity?: string
  count: number
}

export function summarize(person: Person, debts: Debt[]): PersonSummary {
  const list = debts.filter((d) => d.personId === person.id).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
  // two FIFO queues: what they owe me (from "gave") and what I owe them (from "got")
  const theyOwe: OpenItem[] = []
  const iOwe: OpenItem[] = []
  for (const d of list) {
    let amt = d.amount
    const [against, into] = d.kind === 'gave' ? [iOwe, theyOwe] : [theyOwe, iOwe]
    while (amt > 0.0001 && against.length) {
      const head = against[0]
      const use = Math.min(head.left, amt)
      head.left -= use
      amt -= use
      if (head.left <= 0.0001) against.shift()
    }
    if (amt > 0.0001) into.push({ debt: d, left: amt })
  }
  const owe = theyOwe.reduce((s, x) => s + x.left, 0)
  const owed = iOwe.reduce((s, x) => s + x.left, 0)
  const balance = round(owe - owed)
  const open = balance > 0 ? theyOwe : balance < 0 ? iOwe : []
  const today = dayKey(todayISO())
  const dues = open.filter((o) => o.debt.dueDate).map((o) => o.debt.dueDate!).sort()
  const overdue = round(open.filter((o) => o.debt.dueDate && o.debt.dueDate < today).reduce((s, o) => s + o.left, 0))
  return { person, balance, open, nextDue: dues[0], overdue, lastActivity: list[list.length - 1]?.date, count: list.length }
}

export function summarizeAll(people: Person[], debts: Debt[]) {
  const rows = people.filter((p) => !p.archived).map((p) => summarize(p, debts))
  const get = rows.filter((r) => r.balance > 0).reduce((s, r) => s + r.balance, 0)
  const give = rows.filter((r) => r.balance < 0).reduce((s, r) => s - r.balance, 0)
  const overdueGet = rows.filter((r) => r.balance > 0).reduce((s, r) => s + r.overdue, 0)
  const overdueGive = rows.filter((r) => r.balance < 0).reduce((s, r) => s + r.overdue, 0)
  return { rows, get: round(get), give: round(give), net: round(get - give), overdueGet, overdueGive }
}

/** Amounts I owe with a due date (used as upcoming bills in Safe-to-Spend) */
export function myDueDebts(people: Person[], debts: Debt[]) {
  const out: { name: string; amount: number; date: string }[] = []
  for (const p of people) {
    const s = summarize(p, debts)
    if (s.balance >= 0) continue
    for (const o of s.open) if (o.debt.dueDate) out.push({ name: `Pay back ${p.name}`, amount: round(o.left), date: o.debt.dueDate })
  }
  return out
}

const round = (n: number) => Math.round(n * 100) / 100

/** Due-today / overdue reminders, at most once per day */
export function dueReminders(people: Person[], debts: Debt[]) {
  const key = 'ledger-reminded-' + dayKey(todayISO())
  if (localStorage.getItem(key)) return []
  const today = dayKey(todayISO())
  const out: string[] = []
  for (const p of people) {
    if (p.archived) continue
    const s = summarize(p, debts)
    if (!s.balance || !s.nextDue || s.nextDue > today) continue
    const amt = `${getCurrency()} ${num(s.overdue || Math.abs(s.balance))}`
    out.push(s.balance > 0 ? `${p.name} should pay you back ${amt}${s.nextDue < today ? ' (overdue)' : ' today'}` : `Pay back ${p.name} ${amt}${s.nextDue < today ? ' (overdue)' : ' today'}`)
  }
  if (out.length) localStorage.setItem(key, '1')
  return out
}

export function reminderText(s: PersonSummary) {
  const amt = `${getCurrency()} ${num(Math.abs(s.balance))}`
  const due = s.nextDue ? ` (due ${new Date(s.nextDue + 'T00:00').toLocaleDateString('en-US', { day: 'numeric', month: 'short' })})` : ''
  return s.balance > 0
    ? `Hi ${s.person.name}, just a friendly reminder about the ${amt}${due} I lent you. No rush if it's difficult — thank you! 😊`
    : `Hi ${s.person.name}, I haven't forgotten the ${amt}${due} I owe you. I'll pay you back soon — thank you for your help! 🙏`
}

/** Opens WhatsApp (if a phone number is saved) or the share sheet with a polite reminder */
export async function sendReminder(s: PersonSummary) {
  const text = reminderText(s)
  const phone = s.person.phone?.replace(/[^\d]/g, '')
  if (phone && phone.length >= 7) {
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
    const el = (window as unknown as { electron?: { openExternal: (u: string) => void } }).electron
    if (el) el.openExternal(url)
    else window.open(url, '_blank', 'noopener,noreferrer')
    return 'whatsapp'
  }
  if (navigator.share) {
    await navigator.share({ text }).catch(() => {})
    return 'share'
  }
  await navigator.clipboard.writeText(text)
  return 'copied'
}

// ───────── writes (keep the optional wallet transaction in sync) ─────────
export async function saveDebt(d: Debt, opts: { recordInAccount: boolean; personName: string }) {
  return db.transaction('rw', [db.debts, db.transactions], async () => {
    const id = d.id ?? (await db.debts.add({ ...d }))
    let txId = d.txId
    if (opts.recordInAccount && d.accountId != null) {
      const tx = {
        type: d.kind === 'gave' ? ('withdrawal' as const) : ('deposit' as const),
        amount: d.amount,
        date: d.date,
        accountId: d.accountId,
        note: d.kind === 'gave' ? `To ${opts.personName}${d.note ? ' · ' + d.note : ''}` : `From ${opts.personName}${d.note ? ' · ' + d.note : ''}`,
        source: 'manual' as const,
        debtId: id,
        createdAt: Date.now(),
      }
      if (txId && (await db.transactions.get(txId))) await db.transactions.update(txId, tx)
      else txId = await db.transactions.add(tx)
    } else if (txId) {
      await db.transactions.delete(txId)
      txId = undefined
    }
    await db.debts.put({ ...d, id, txId })
    return id
  })
}

export async function deleteDebt(d: Debt) {
  await db.transaction('rw', [db.debts, db.transactions], async () => {
    if (d.txId) await db.transactions.delete(d.txId)
    await db.debts.delete(d.id!)
  })
}

export async function settleUp(s: PersonSummary, accountId?: number) {
  const amount = Math.abs(s.balance)
  if (!amount) return
  await saveDebt(
    { personId: s.person.id!, kind: s.balance > 0 ? 'got' : 'gave', amount, date: toLocalISO(new Date()), note: 'Settled up', accountId, createdAt: Date.now() },
    { recordInAccount: accountId != null, personName: s.person.name },
  )
}

export const PERSON_COLORS = ['#0A84FF', '#30D158', '#FF9F0A', '#BF5AF2', '#FF375F', '#64D2FF', '#5E5CE6', '#FF6B35', '#32ADE6', '#AC8E68']
export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join('')
}
