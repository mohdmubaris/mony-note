import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addEvery, budgetSpent, periodRange, recommendedDaily, signedAmount, totals } from '../src/lib/finance'
import { detectSubscriptions, safeToSpend } from '../src/lib/insights'
import type { Account, Budget, Transaction } from '../src/types'

const tx = (p: Partial<Transaction>): Transaction => ({ type: 'expense', amount: 0, date: '2026-11-10T12:00', accountId: 1, source: 'manual', createdAt: 0, ...p })

describe('balances', () => {
  it('income/deposit add, expense/withdrawal/saving subtract', () => {
    const t = totals([tx({ type: 'income', amount: 5000 }), tx({ type: 'deposit', amount: 100 }), tx({ type: 'expense', amount: 1200 }), tx({ type: 'withdrawal', amount: 300 }), tx({ type: 'saving', amount: 500 })])
    expect(t.balance).toBe(3100)
  })
  it('transfers move money between accounts but not overall', () => {
    const t = tx({ type: 'transfer', amount: 200, accountId: 1, toAccountId: 2 })
    expect(totals([t]).balance).toBe(0)
    expect(totals([t], 1).balance).toBe(-200)
    expect(totals([t], 2).balance).toBe(200)
    expect(signedAmount(t, 2)).toBe(200)
  })
})

describe('periods & budgets', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-25T12:00:00'))
  })
  afterEach(() => vi.useRealTimers())

  it('monthly range is the calendar month', () => {
    const [s, e] = periodRange('monthly', new Date('2026-11-25T12:00'))
    expect([s.getDate(), s.getMonth(), e.getMonth()]).toEqual([1, 10, 11])
  })
  it('budget only counts its categories', () => {
    const b: Budget = { name: 'Food', amount: 500, period: 'monthly', categoryIds: [1], emoji: '🍔', createdAt: 0 }
    const spent = budgetSpent(b, [tx({ amount: 40, categoryId: 1 }), tx({ amount: 99, categoryId: 2 }), tx({ amount: 10, categoryId: 1, date: '2026-10-30T12:00' })], periodRange('monthly'))
    expect(spent).toBe(40)
  })
  it('recommended daily = what is left / days left', () => {
    expect(Math.round(recommendedDaily(600, periodRange('monthly')))).toBe(100) // Nov 25 → 6 days left
  })
  it('adding a month keeps the day', () => expect(addEvery('2026-01-15', 'month')).toBe('2026-02-15'))
})

describe('subscription leak detector & safe-to-spend', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-25T12:00:00'))
  })
  afterEach(() => vi.useRealTimers())

  const netflix = ['2026-08-28', '2026-09-28', '2026-10-28'].map((d) => tx({ amount: 39, merchant: 'Netflix', date: d + 'T09:00' }))

  it('finds a monthly charge and predicts the next one', () => {
    const [s] = detectSubscriptions(netflix)
    expect(s).toMatchObject({ every: 'month', amount: 39, next: '2026-11-28', count: 3 })
  })
  it('ignores one-off purchases', () => {
    expect(detectSubscriptions([tx({ amount: 500, merchant: 'IKEA' })])).toHaveLength(0)
  })
  it('safe-to-spend reserves bills, friends I owe and excludes savings accounts', () => {
    const accounts: Account[] = [
      { id: 1, name: 'Bank', emoji: '', color: '', kind: 'bank', openingBalance: 3000, order: 0, createdAt: 0 },
      { id: 2, name: 'Savings', emoji: '', color: '', kind: 'savings', openingBalance: 10000, order: 1, createdAt: 0 },
    ]
    const s = safeToSpend(accounts, netflix, [], [], detectSubscriptions(netflix), [{ name: 'Pay back Sara', amount: 250, date: '2026-11-20' }])
    // 3000 − 3×39 (past netflix) = 2883 spendable; bills: netflix 39 + Sara 250 (overdue → due today)
    expect(s.spendable).toBe(2883)
    expect(s.upcomingBills).toBe(289)
    expect(s.daysLeft).toBe(6)
    expect(Math.round(s.perDay)).toBe(Math.round((2883 - 289) / 6))
  })
})

describe('accounts left out of the total balance (credit cards)', () => {
  const card = new Set([2])
  it('card spending is spending but does not change my balance', () => {
    const t = totals([tx({ type: 'income', amount: 1000 }), tx({ type: 'expense', amount: 200, accountId: 2 })], undefined, card)
    expect(t.expense).toBe(200)
    expect(t.balance).toBe(1000)
  })
  it('paying the card from the bank lowers my balance', () => {
    const t = totals([tx({ type: 'income', amount: 1000 }), tx({ type: 'transfer', amount: 300, accountId: 1, toAccountId: 2 })], undefined, card)
    expect(t.balance).toBe(700)
    expect(t.expense).toBe(0)
  })
  it('a transfer marked as spending shows in expenses', () => {
    const x = tx({ type: 'transfer', amount: 300, accountId: 1, toAccountId: 2, asExpense: true })
    expect(totals([x]).expense).toBe(300)
    expect(totals([x]).balance).toBe(0)
    expect(totals([x], 1).expense).toBe(300)
    expect(totals([x], 1).balance).toBe(-300)
    expect(totals([x], 2).balance).toBe(300)
    expect(signedAmount(x)).toBe(-300)
  })
})
