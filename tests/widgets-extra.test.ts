import { describe, expect, it } from 'vitest'
import { homeSummary, widgetExtras } from '../src/lib/widgets'
import type { AppData } from '../src/store'

const day = (offset: number, h = 10) => {
  const d = new Date()
  d.setDate(d.getDate() - offset)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(h)}:00`
}
const cats = [
  { id: 1, name: 'Coffee', emoji: '☕', color: '#000', kind: 'expense', order: 0 },
  { id: 2, name: 'Groceries', emoji: '🛒', color: '#000', kind: 'expense', order: 1 },
  { id: 3, name: 'Salary', emoji: '💵', color: '#000', kind: 'income', order: 0 },
]
const tx = (id: number, cat: number, amount: number, d: string, type = 'expense') => ({ id, type, amount, date: d, categoryId: cat, accountId: 9, source: 'manual', createdAt: 1 })
const txs = [tx(1, 1, 15, day(0)), tx(2, 1, 15, day(1)), tx(3, 1, 15, day(2)), tx(4, 2, 120, day(1)), tx(5, 3, 5000, day(3), 'income')].sort((a, b) => b.date.localeCompare(a.date))
const d = {
  txs,
  categories: cats,
  catMap: new Map(cats.map((c) => [c.id, c])),
  accounts: [{ id: 9, name: 'Wallet', emoji: '👛', color: '', kind: 'cash', openingBalance: 0, order: 0, createdAt: 1 }],
  accMap: new Map(),
  budgets: [],
  goals: [],
  people: [],
  debts: [],
  planned: [],
  widgets: [],
  inbox: [],
  settings: { currency: 'AED' },
} as unknown as AppData

describe('widget extras', () => {
  it('favourites = most used expense categories', () => {
    expect(widgetExtras(d).favorites[0].name).toBe('Coffee')
  })
  it('usual entries = same category + amount at least twice (one-tap presets)', () => {
    const p = widgetExtras(d).presets
    expect(p).toHaveLength(1)
    expect(p[0]).toMatchObject({ categoryId: 1, amount: 15, name: 'Coffee' })
  })
  it('streak counts days in a row with an entry', () => expect(widgetExtras(d).streak).toBe(4))
  it('today + week + recent are filled', () => {
    const x = widgetExtras(d)
    expect(x.todayX.count).toBe(1)
    expect(x.week).toHaveLength(7)
    expect(x.recent[0].title).toBe('Coffee')
  })
  it('does not overwrite the older widgets\' plain "today" text', () => {
    const merged = { ...homeSummary(d), ...widgetExtras(d) }
    expect(typeof merged.today).toBe('string')
  })
  it('shows the currency once (not "AED AED")', () => {
    const s = JSON.stringify({ ...homeSummary(d), ...widgetExtras(d) })
    expect(s).not.toMatch(/([A-Z]{3}) /)
  })
  it('hides amounts when asked', () => expect(widgetExtras(d, true).todayX.spent).toBe('••••'))
})
