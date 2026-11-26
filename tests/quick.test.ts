import { describe, expect, it, vi } from 'vitest'

vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'web' }, registerPlugin: () => ({}) }))
const { db } = await import('../src/db')
const { recordQuick } = await import('../src/lib/nativeCapture')

describe('quick add (Siri / Back Tap / Android pop-up)', () => {
  it('records valid entries with the right category, skips bad ones', async () => {
    await db.accounts.add({ name: 'Wallet', emoji: '👛', color: '', kind: 'cash', openingBalance: 0, order: 0, createdAt: 1 })
    const food = (await db.categories.add({ name: 'Food', emoji: '🍽️', color: '', kind: 'expense', order: 0 })) as number
    const salary = (await db.categories.add({ name: 'Salary', emoji: '💵', color: '', kind: 'income', order: 0 })) as number
    const n = await recordQuick([
      { type: 'expense', amount: 45.5, category: 'food', note: 'Lunch', at: Date.now() - 60000 }, // iPhone: category by name
      { type: 'income', amount: 3000, categoryId: salary, at: Date.now() }, // Android: category by id
      { type: 'expense', amount: -5, category: 'Food', at: Date.now() }, // invalid
      { type: 'expense', amount: Number.NaN, at: Date.now() }, // invalid
    ])
    expect(n).toBe(2)
    const txs = await db.transactions.toArray()
    const lunch = txs.find((t) => t.note === 'Lunch')!
    expect(lunch.amount).toBe(45.5)
    expect(lunch.categoryId).toBe(food)
    expect(lunch.type).toBe('expense')
    expect(txs.find((t) => t.type === 'income')!.categoryId).toBe(salary)
  })
})
