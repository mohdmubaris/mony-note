import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../src/db'
import { parseVCard } from '../src/lib/contacts'
import { safeToSpend } from '../src/lib/insights'
import { addNotice, runAutoNotices } from '../src/lib/notices'
import type { AppData } from '../src/store'
import type { Account, Transaction } from '../src/types'

const tx = (p: Partial<Transaction>): Transaction => ({ type: 'expense', amount: 0, date: '2026-11-10T12:00', accountId: 1, source: 'manual', createdAt: 0, ...p })
const wallet: Account = { id: 1, name: 'Wallet', emoji: '👛', color: '#000', kind: 'cash', openingBalance: 0, order: 0, createdAt: 0 }

describe('Safe-to-Spend plans', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-21T12:00:00')) // 10 days left in November (21..30)
  })
  afterEach(() => vi.useRealTimers())

  it('monthly: what is left this month, spread over the days left', () => {
    const txs = [tx({ amount: 1000, date: '2026-11-05T10:00' }), tx({ amount: 50, date: '2026-11-21T09:00' })]
    const s = safeToSpend([wallet], txs, [], [], [], [], { mode: 'monthly', amount: 3000, level: 'normal' })
    // before today: 1000 spent → 2000 left for 10 days = 200/day; 50 spent today → 150 left
    expect(s.perDay).toBeCloseTo(200)
    expect(s.leftToday).toBeCloseTo(150)
    expect(s.safeThisMonth).toBeCloseTo(1950)
    expect(s.status).toBe('good')
  })

  it('levels change the allowance (saver 0.8x, extreme 1.5x)', () => {
    const saver = safeToSpend([wallet], [], [], [], [], [], { mode: 'daily', amount: 100, level: 'saver' })
    const extreme = safeToSpend([wallet], [], [], [], [], [], { mode: 'daily', amount: 100, level: 'extreme' })
    expect(saver.perDay).toBeCloseTo(80)
    expect(extreme.perDay).toBeCloseTo(150)
  })

  it('daily: fixed amount minus what was spent today, and goes "over"', () => {
    const s = safeToSpend([wallet], [tx({ amount: 130, date: '2026-11-21T08:00' })], [], [], [], [], { mode: 'daily', amount: 100, level: 'normal' })
    expect(s.leftToday).toBeCloseTo(-30)
    expect(s.status).toBe('over')
  })

  it('without a plan it still works from balances (auto)', () => {
    const s = safeToSpend([{ ...wallet, openingBalance: 1000 }], [], [], [], [])
    expect(s.plan.mode).toBe('auto')
    expect(s.perDay).toBeCloseTo(100)
  })
})

describe('contact cards (.vcf)', () => {
  it('reads name and phone', () => {
    const v = 'BEGIN:VCARD\r\nVERSION:3.0\r\nN:Khan;Sara;;;\r\nFN:Sara Khan\r\nTEL;TYPE=CELL:+971 50 123 4567\r\nEND:VCARD'
    expect(parseVCard(v)).toEqual({ name: 'Sara Khan', phone: '+971 50 123 4567' })
  })
  it('falls back to N when FN is missing', () => {
    expect(parseVCard('BEGIN:VCARD\nN:Ali;Omar;;;\nEND:VCARD')?.name).toBe('Omar Ali')
  })
  it('returns null for junk', () => {
    expect(parseVCard('hello')).toBeNull()
  })
})

describe('notification center', () => {
  beforeEach(async () => {
    await db.notices.clear()
  })

  it('never adds the same notice twice', async () => {
    const n = { key: 'x1', kind: 'tip' as const, icon: '💡', title: 'Hi', body: 'There' }
    expect(await addNotice(n)).toBe(true)
    expect(await addNotice(n)).toBe(false)
    expect(await db.notices.count()).toBe(1)
  })

  it('creates welcome, budget and friend reminders from data', async () => {
    const today = new Date()
    const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const d = {
      accounts: [wallet],
      categories: [],
      txs: [tx({ amount: 900, date: iso(today) + 'T09:00' })],
      budgets: [{ id: 7, name: 'Food', amount: 1000, period: 'monthly', categoryIds: [], emoji: '🍽️', createdAt: 0 }],
      goals: [],
      planned: [],
      inbox: [],
      widgets: [],
      people: [{ id: 1, name: 'Sara', color: '#f00', createdAt: 0 }],
      debts: [{ id: 1, personId: 1, kind: 'got', amount: 200, date: iso(today) + 'T08:00', dueDate: iso(today), createdAt: 0 }],
      settings: { firstOpen: Date.now() },
      catMap: new Map(),
      accMap: new Map([[1, wallet]]),
    } as unknown as AppData
    await runAutoNotices(d)
    const keys = (await db.notices.toArray()).map((n) => n.key)
    expect(keys).toContain('welcome')
    expect(keys.some((k) => k.startsWith('budget-80-7'))).toBe(true)
    expect(keys.some((k) => k.startsWith('owe-Pay back Sara'))).toBe(true)
    // running again adds nothing new
    const n = await db.notices.count()
    await runAutoNotices(d)
    expect(await db.notices.count()).toBe(n)
  })
})
