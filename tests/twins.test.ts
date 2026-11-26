import { describe, expect, it } from 'vitest'
import { MonyDB, mergeTwinAccounts } from '../src/db'

describe('twin default accounts (old start-up bug)', () => {
  it('merges accounts created twice at start-up and moves their transactions', async () => {
    const d = new MonyDB('twins-1')
    const t0 = 1_700_000_000_000
    await d.accounts.bulkAdd([
      { id: 1085656517, name: 'Wallet', emoji: '👛', color: '', kind: 'cash', openingBalance: 0, order: 0, createdAt: t0 },
      { id: 1838776373950732, name: 'Wallet', emoji: '👛', color: '', kind: 'cash', openingBalance: 0, order: 0, createdAt: t0 + 2 },
    ] as never[])
    await d.transactions.add({ type: 'expense', amount: 5, date: '2026-11-26T10:00', accountId: 1838776373950732, source: 'manual', createdAt: 1 })
    await d.transactions.add({ type: 'expense', amount: 7, date: '2026-11-26T10:00', accountId: 1085656517, source: 'manual', createdAt: 1 })
    await d.transactions.add({ type: 'expense', amount: 9, date: '2026-11-26T10:00', accountId: 1085656517, source: 'manual', createdAt: 1 })
    expect(await mergeTwinAccounts(d)).toBe(1)
    const acc = await d.accounts.toArray()
    expect(acc.map((a) => a.id)).toEqual([1085656517])
    expect((await d.transactions.toArray()).every((x) => x.accountId === 1085656517)).toBe(true)
    expect(await mergeTwinAccounts(d)).toBe(0) // once
  })
  it('never merges accounts a person made themselves', async () => {
    const d = new MonyDB('twins-2')
    await d.accounts.bulkAdd([
      { id: 11, name: 'Bank', emoji: '', color: '', kind: 'bank', openingBalance: 0, order: 0, createdAt: 1_700_000_000_000 },
      { id: 12, name: 'Bank', emoji: '', color: '', kind: 'bank', openingBalance: 0, order: 1, createdAt: 1_700_000_600_000 },
    ] as never[])
    expect(await mergeTwinAccounts(d)).toBe(0)
    expect(await d.accounts.count()).toBe(2)
  })
})
