import { beforeEach, describe, expect, it } from 'vitest'
import { addMissingDefaultCategories, db, DEFAULT_EXPENSE, DEFAULT_INCOME, mergeDuplicateCategories } from '../src/db'

describe('category upgrades', () => {
  beforeEach(async () => {
    await Promise.all([db.categories.clear(), db.transactions.clear(), db.budgets.clear(), db.settings.clear()])
  })

  it('merges duplicate categories and keeps their transactions and budgets', async () => {
    const a = (await db.categories.add({ name: 'Food', emoji: '🍽️', color: '#f00', kind: 'expense', order: 0 })) as number
    const b = (await db.categories.add({ name: 'food', emoji: '🍽️', color: '#f00', kind: 'expense', order: 1 })) as number
    await db.transactions.add({ type: 'expense', amount: 10, date: '2026-11-01T10:00', accountId: 1, categoryId: b, source: 'manual', createdAt: 0 })
    await db.budgets.add({ name: 'Food', emoji: '🍽️', amount: 100, period: 'monthly', categoryIds: [b], createdAt: 0 })
    await mergeDuplicateCategories()
    expect(await db.categories.count()).toBe(1)
    expect((await db.transactions.toArray())[0].categoryId).toBe(a)
    expect((await db.budgets.toArray())[0].categoryIds).toEqual([a])
  })

  it('adds the new defaults once, without near-duplicates of old ones', async () => {
    await db.categories.add({ name: 'Bills & Utilities', emoji: '💡', color: '#ff0', kind: 'expense', order: 0 })
    await db.categories.add({ name: 'Salary', emoji: '💵', color: '#0f0', kind: 'income', order: 0 })
    await addMissingDefaultCategories()
    const names = (await db.categories.toArray()).map((c) => c.name)
    expect(names).toContain('Vegetables')
    expect(names).toContain('Dividends')
    expect(names).not.toContain('Bills') // covered by "Bills & Utilities"
    expect(names.filter((n) => n === 'Salary')).toHaveLength(1)
    const n = await db.categories.count()
    await addMissingDefaultCategories()
    expect(await db.categories.count()).toBe(n)
    expect(n).toBe(2 + DEFAULT_EXPENSE.length - 2 + DEFAULT_INCOME.length - 1) // minus Bills & Electricity, minus Salary
  })
})
