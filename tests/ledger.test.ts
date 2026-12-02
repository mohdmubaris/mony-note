import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../src/db'
import { deleteDebt, myDueDebts, reminderText, saveDebt, settleUp, summarize, summarizeAll } from '../src/lib/ledger'
import type { Debt, Person } from '../src/types'

const ali: Person = { id: 1, name: 'Ali', color: '#0A84FF', createdAt: 0 }
const sara: Person = { id: 2, name: 'Sara', color: '#30D158', createdAt: 0 }
let n = 0
const d = (personId: number, kind: Debt['kind'], amount: number, date: string, dueDate?: string): Debt => ({ id: ++n, personId, kind, amount, date, dueDate, createdAt: n })

describe('friends ledger math', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-25T12:00:00'))
  })
  afterEach(() => vi.useRealTimers())

  it('lend, partial repayments → correct balance', () => {
    const s = summarize(ali, [d(1, 'gave', 500, '2026-10-01T10:00'), d(1, 'got', 200, '2026-10-05T10:00')])
    expect(s.balance).toBe(300)
  })

  it('repayments clear the OLDEST debt first (FIFO), so overdue is correct', () => {
    const s = summarize(ali, [
      d(1, 'gave', 500, '2026-10-01T10:00', '2026-11-01'), // overdue if unpaid
      d(1, 'gave', 300, '2026-11-10T10:00', '2026-12-20'),
      d(1, 'got', 400, '2026-11-15T10:00'),
      d(1, 'got', 100, '2026-11-20T10:00'),
    ])
    expect(s.balance).toBe(300)
    expect(s.overdue).toBe(0) // the overdue 500 is fully repaid
    expect(s.nextDue).toBe('2026-12-20')
    expect(s.open).toHaveLength(1)
  })

  it('borrowing → negative balance and overdue when past due', () => {
    const s = summarize(sara, [d(2, 'got', 250, '2026-11-01T10:00', '2026-11-20')])
    expect(s.balance).toBe(-250)
    expect(s.overdue).toBe(250)
  })

  it('balance can flip direction (paid back more than owed)', () => {
    const s = summarize(ali, [d(1, 'got', 100, '2026-11-01T10:00'), d(1, 'gave', 150, '2026-11-02T10:00')])
    expect(s.balance).toBe(50)
  })

  it('totals: you get / you give / net', () => {
    const debts = [d(1, 'gave', 300, '2026-11-01T10:00'), d(2, 'got', 250, '2026-11-01T10:00')]
    expect(summarizeAll([ali, sara], debts)).toMatchObject({ get: 300, give: 250, net: 50 })
  })

  it('money I owe with a due date becomes an upcoming bill', () => {
    const bills = myDueDebts([sara], [d(2, 'got', 250, '2026-11-01T10:00', '2026-11-30')])
    expect(bills).toEqual([{ name: 'Pay back Sara', amount: 250, date: '2026-11-30' }])
  })

  it('polite reminder text', () => {
    const s = summarize(ali, [d(1, 'gave', 300, '2026-11-01T10:00', '2026-12-20')])
    expect(reminderText(s)).toContain('300')
    expect(reminderText(s)).toContain('lent you')
  })
})

describe('ledger ↔ wallet sync (real database)', () => {
  it('"also update my account" creates and removes the linked transaction', async () => {
    const pid = await db.people.add({ name: 'Omar', color: '#000', createdAt: 0 })
    const acc = await db.accounts.add({ name: 'Wallet', emoji: '👛', color: '#000', kind: 'cash', openingBalance: 0, order: 0, createdAt: 0 })
    const id = await saveDebt({ personId: pid!, kind: 'gave', amount: 100, date: '2026-11-25T12:00', accountId: acc!, createdAt: 1 }, { recordInAccount: true, personName: 'Omar' })
    const debt = (await db.debts.get(id))!
    const tx = (await db.transactions.get(debt.txId!))!
    expect(tx).toMatchObject({ type: 'withdrawal', amount: 100, note: 'To Omar', debtId: id })
    await deleteDebt(debt)
    expect(await db.transactions.get(debt.txId!)).toBeUndefined()
  })

  it('settle up brings the balance to zero', async () => {
    const pid = (await db.people.add({ name: 'Zara', color: '#000', createdAt: 0 }))!
    await saveDebt({ personId: pid, kind: 'got', amount: 75, date: '2026-11-20T12:00', createdAt: 1 }, { recordInAccount: false, personName: 'Zara' })
    const p = (await db.people.get(pid))!
    await settleUp(summarize(p, await db.debts.toArray()))
    expect(summarize(p, await db.debts.toArray()).balance).toBe(0)
  })
})

describe('friends in different currencies', () => {
  it('keeps INR and AED apart instead of adding them up', () => {
    const people = [
      { id: 1, name: 'Muthu', color: '#000', currency: 'INR', createdAt: 1 },
      { id: 2, name: 'Rinas', color: '#000', currency: 'AED', createdAt: 1 },
    ] as Person[]
    const debts = [
      { id: 1, personId: 1, kind: 'got', amount: 10000, date: '2026-10-03T10:00', createdAt: 1 },
      { id: 2, personId: 2, kind: 'got', amount: 1500, date: '2026-12-10T10:00', createdAt: 1 },
    ] as Debt[]
    const s = summarizeAll(people, debts)
    expect(s.mixed).toBe(true)
    const inr = s.byCur.find((t) => t.cur === 'INR')!
    const aed = s.byCur.find((t) => t.cur === 'AED')!
    expect(inr.give).toBe(10000)
    expect(aed.give).toBe(1500)
  })
})

describe('one friend, several currencies (never converted)', () => {
  const keshu: Person = { id: 7, name: 'Keshu', color: '#FF9F0A', currency: 'AED', createdAt: 0 }
  const e = (kind: Debt['kind'], amount: number, currency: string | undefined, date: string): Debt => ({ id: ++n, personId: 7, kind, amount, currency, date, createdAt: n })
  const list = [e('got', 20000, undefined, '2026-11-02T10:00'), e('got', 15000, 'INR', '2026-05-29T10:00'), e('gave', 42, 'AED', '2026-11-20T10:00'), e('got', 11000, 'INR', '2025-09-01T10:00')]
  it('keeps a separate balance per currency', () => {
    const s = summarize(keshu, list)
    expect(s.byCur.map((b) => [b.cur, b.balance])).toEqual([
      ['AED', -19958],
      ['INR', -26000],
    ])
  })
  it('repayments only count against the same currency', () => {
    const s = summarize(keshu, [...list, e('gave', 26000, 'INR', '2026-12-01T10:00')])
    expect(s.byCur.map((b) => [b.cur, b.balance])).toEqual([['AED', -19958]])
  })
  it('totals and reminders list each currency apart', () => {
    const all = summarizeAll([keshu], list)
    expect(all.byCur.map((t) => [t.cur, t.give])).toEqual(expect.arrayContaining([['AED', 19958], ['INR', 26000]]))
    expect(reminderText(summarize(keshu, list))).toContain('AED 19,958 + INR 26,000')
  })
})
