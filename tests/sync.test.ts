import { beforeEach, describe, expect, it } from 'vitest'
import { MonyDB } from '../src/db'
import { accountId, applySnapshot, buildSnapshot, categoryId, getTombs, isDirty, LEGACY_MAX, migrateIds, newId, ruleId, setDirty } from '../src/lib/syncCore'

let n = 0
const fresh = () => new MonyDB('sync-test-' + n++)

/** a device that has the default wallet + categories, like a fresh install */
async function seeded() {
  const d = fresh()
  await d.accounts.bulkAdd([
    { id: accountId('Wallet'), name: 'Wallet', emoji: '👛', color: '#000', kind: 'cash', openingBalance: 0, order: 0, createdAt: 1, mt: 0 },
  ] as never[])
  await d.categories.bulkAdd([
    { id: categoryId('expense', 'Food'), name: 'Food', emoji: '🍽️', color: '#000', kind: 'expense', order: 0, mt: 0 },
    { id: categoryId('expense', 'Travel'), name: 'Travel', emoji: '✈️', color: '#000', kind: 'expense', order: 1, mt: 0 },
  ] as never[])
  setDirty(d, false)
  return d
}
/** phone → cloud → laptop */
const sync = async (from: MonyDB, to: MonyDB, firstSync = false) => applySnapshot(to, await buildSnapshot(from), firstSync)

beforeEach(() => localStorage.clear())

describe('ids', () => {
  it('newId is unique even for thousands made in the same millisecond', () => {
    const s = new Set(Array.from({ length: 5000 }, newId))
    expect(s.size).toBe(5000)
    expect([...s].every((x) => x > LEGACY_MAX * 2 && Number.isSafeInteger(x))).toBe(true)
  })
  it('defaults get the same id on every device', () => {
    expect(categoryId('expense', 'Food')).toBe(categoryId('expense', ' food '))
    expect(categoryId('expense', 'Food')).not.toBe(categoryId('income', 'Food'))
    expect(accountId('Wallet')).toBeGreaterThanOrEqual(LEGACY_MAX)
  })
  it('new records get a global id and mark the device as changed', async () => {
    const d = await seeded()
    const id = await d.transactions.add({ type: 'expense', amount: 5, date: '2026-11-26T10:00', accountId: accountId('Wallet'), source: 'manual', createdAt: 1 })
    expect(id).toBeGreaterThan(LEGACY_MAX * 2)
    expect(isDirty(d)).toBe(true)
    const t = (await d.transactions.get(id)) as unknown as { mt: number }
    expect(t.mt).toBeGreaterThan(0)
    const rid = await d.rules.add({ keyword: 'Starbucks', categoryId: 1, type: 'expense', hits: 1 })
    expect(rid).toBe(ruleId('starbucks'))
  })
})

describe('moving old devices to global ids', () => {
  it('renumbers records and fixes every reference', async () => {
    const d = fresh()
    // an old install: ids 1, 2, 3 … (written silently like the old app did, without mt)
    await d.accounts.bulkAdd([{ id: 1, name: 'Wallet', emoji: '', color: '', kind: 'cash', openingBalance: 50, order: 0, createdAt: 1 }])
    await d.categories.bulkAdd([{ id: 7, name: 'Food', emoji: '', color: '', kind: 'expense', order: 0 }])
    await d.goals.add({ id: 2, name: 'Car', emoji: '', color: '', target: 100, createdAt: 1 })
    await d.transactions.bulkAdd([{ id: 3, type: 'expense', amount: 9, date: '2026-01-01T10:00', categoryId: 7, accountId: 1, goalId: 2, source: 'manual', createdAt: 1 }])
    await d.budgets.add({ id: 4, name: 'Food', amount: 10, period: 'monthly', categoryIds: [7], emoji: '', createdAt: 1 })
    await d.people.add({ id: 5, name: 'Sara', color: '', createdAt: 1 })
    await d.debts.add({ id: 6, personId: 5, kind: 'gave', amount: 3, date: '2026-01-01T10:00', txId: 3, accountId: 1, createdAt: 1 })
    await d.widgets.add({ id: 8, type: 'goal', size: 'small', config: { bg: 'glass', color: '', goalId: 2, accountId: 1 }, order: 0, pinned: false })
    localStorage.setItem('account', '1')

    expect(await migrateIds(d)).toBe(true)
    const acc = (await d.accounts.toArray())[0]
    const cat = (await d.categories.toArray())[0]
    const goal = (await d.goals.toArray())[0]
    const tx = (await d.transactions.toArray())[0]
    const person = (await d.people.toArray())[0]
    expect(acc.id).toBe(accountId('Wallet'))
    expect(cat.id).toBe(categoryId('expense', 'Food'))
    expect(tx.id!).toBeGreaterThan(LEGACY_MAX)
    expect([tx.categoryId, tx.accountId, tx.goalId]).toEqual([cat.id, acc.id, goal.id])
    expect((await d.budgets.toArray())[0].categoryIds).toEqual([cat.id])
    const debt = (await d.debts.toArray())[0]
    expect([debt.personId, debt.txId, debt.accountId]).toEqual([person.id, tx.id, acc.id])
    const w = (await d.widgets.toArray())[0]
    expect([w.config.goalId, w.config.accountId]).toEqual([goal.id, acc.id])
    expect(localStorage.getItem('account')).toBe(String(acc.id))
    expect(getTombs(d)).toEqual([]) // moving ids is not "deleting"
    expect(await migrateIds(d)).toBe(false) // runs once
  })
})

describe('two devices', () => {
  it('a laptop signing in gets everything from the phone', async () => {
    const phone = await seeded()
    const laptop = await seeded()
    await phone.accounts.update(accountId('Wallet'), { openingBalance: 500 })
    await phone.transactions.add({ type: 'expense', amount: 12, date: '2026-11-26T09:00', categoryId: categoryId('expense', 'Food'), accountId: accountId('Wallet'), source: 'manual', createdAt: 1 })
    await phone.settings.put({ key: 'currency', value: 'INR' })
    await phone.settings.put({ key: 'pin', value: 'secret' }) // device-only

    await sync(phone, laptop, true)
    expect(await laptop.transactions.count()).toBe(1)
    expect((await laptop.accounts.get(accountId('Wallet')))!.openingBalance).toBe(500)
    expect((await laptop.settings.get('currency'))?.value).toBe('INR')
    expect(await laptop.settings.get('pin')).toBeUndefined()
    expect(await laptop.categories.count()).toBe(2) // no duplicate "Food"
  })

  it('both devices add things offline → both keep everything', async () => {
    const a = await seeded()
    const b = await seeded()
    await a.transactions.add({ type: 'expense', amount: 1, date: '2026-11-26T09:00', accountId: accountId('Wallet'), source: 'manual', createdAt: 1 })
    await b.transactions.add({ type: 'income', amount: 2, date: '2026-11-26T09:00', accountId: accountId('Wallet'), source: 'manual', createdAt: 1 })
    await sync(a, b)
    await sync(b, a)
    expect(await a.transactions.count()).toBe(2)
    expect(await b.transactions.count()).toBe(2)
  })

  it('the newest edit wins', async () => {
    const a = await seeded()
    const b = await seeded()
    const id = await a.transactions.add({ type: 'expense', amount: 1, date: '2026-11-26T09:00', accountId: accountId('Wallet'), source: 'manual', createdAt: 1 })
    await sync(a, b)
    await new Promise((r) => setTimeout(r, 5))
    await b.transactions.update(id, { amount: 99 })
    await sync(b, a)
    expect((await a.transactions.get(id))!.amount).toBe(99)
    // an older copy coming back does not undo it
    await a.transactions.update(id, { note: 'x' })
    await sync(b, a)
    expect((await a.transactions.get(id))!.note).toBe('x')
  })

  it('deleting on one device deletes everywhere (and does not come back)', async () => {
    const a = await seeded()
    const b = await seeded()
    const id = await a.transactions.add({ type: 'expense', amount: 1, date: '2026-11-26T09:00', accountId: accountId('Wallet'), source: 'manual', createdAt: 1 })
    await sync(a, b)
    await new Promise((r) => setTimeout(r, 5))
    await b.transactions.delete(id)
    await sync(a, b) // a's old copy must not resurrect it on b
    expect(await b.transactions.get(id)).toBeUndefined()
    await sync(b, a)
    expect(await a.transactions.get(id)).toBeUndefined()
  })

  it('clearing a table is recorded as deletions too', async () => {
    const a = await seeded()
    const b = await seeded()
    await a.transactions.add({ type: 'expense', amount: 1, date: '2026-11-26T09:00', accountId: accountId('Wallet'), source: 'manual', createdAt: 1 })
    await sync(a, b)
    await new Promise((r) => setTimeout(r, 5))
    await a.transactions.clear()
    await sync(a, b)
    expect(await b.transactions.count()).toBe(0)
  })

  it('receipt photos stay on their device and are not lost by a merge', async () => {
    const a = await seeded()
    const b = await seeded()
    const id = await a.transactions.add({ type: 'expense', amount: 1, date: '2026-11-26T09:00', accountId: accountId('Wallet'), source: 'manual', createdAt: 1, photo: 'data:image/jpeg;base64,AAAA' })
    const snap = await buildSnapshot(a)
    expect(JSON.stringify(snap)).not.toContain('base64,AAAA')
    await sync(a, b)
    await new Promise((r) => setTimeout(r, 5))
    await b.transactions.update(id, { note: 'lunch' })
    await sync(b, a)
    const t = (await a.transactions.get(id))!
    expect(t.note).toBe('lunch')
    expect(t.photo).toContain('AAAA')
  })

  it('signing in to a different account on this device shows that account, without mixing', async () => {
    const other = await seeded()
    await other.transactions.add({ type: 'income', amount: 7, date: '2026-11-26T09:00', accountId: accountId('Wallet'), source: 'manual', createdAt: 1 })
    const here = await seeded()
    await here.transactions.add({ type: 'expense', amount: 1, date: '2026-11-26T09:00', accountId: accountId('Wallet'), source: 'manual', createdAt: 1 })
    await here.settings.put({ key: 'pin', value: 'keep-me' })
    await applySnapshot(here, await buildSnapshot(other), true, true)
    const txs = await here.transactions.toArray()
    expect(txs.map((t) => t.amount)).toEqual([7])
    expect((await here.settings.get('pin'))?.value).toBe('keep-me')
    expect(isDirty(here)).toBe(false)
  })

  it('learned rules with the same keyword merge instead of failing', async () => {
    const a = await seeded()
    const b = await seeded()
    await a.rules.add({ keyword: 'uber', categoryId: categoryId('expense', 'Travel'), type: 'expense', hits: 3 })
    // an older device that learned the same keyword under another id
    await b.rules.add({ id: 123456789012345, keyword: 'uber', categoryId: categoryId('expense', 'Food'), type: 'expense', hits: 1 } as never)
    await sync(a, b)
    const rules = await b.rules.toArray()
    expect(rules).toHaveLength(1)
    expect(rules[0].hits).toBe(3)
  })
})

describe('sync progress (returning user)', () => {
  it('reports merge progress up to all records, in order', async () => {
    const phone = await seeded()
    await phone.transactions.bulkAdd(
      Array.from({ length: 1200 }, (_, i) => ({ type: 'expense', amount: i + 1, date: '2026-11-26T10:00', accountId: accountId('Wallet'), source: 'manual', createdAt: i })) as never[],
    )
    const laptop = fresh()
    const seen: [number, number][] = []
    const snap = await buildSnapshot(phone)
    await applySnapshot(laptop, snap, true, false, (done, total) => seen.push([done, total]))
    const total = Object.values(snap.tables).reduce((a, r) => a + (r?.length ?? 0), 0)
    expect(seen.length).toBeGreaterThan(1)
    expect(seen.every(([, t]) => t === total)).toBe(true)
    expect(seen.map(([d]) => d)).toEqual([...seen.map(([d]) => d)].sort((a, b) => a - b))
    expect(seen.at(-1)![0]).toBe(total)
    expect(await laptop.transactions.count()).toBe(1200)
  })
})

describe('attachments stay on the device', () => {
  const photo = 'data:image/jpeg;base64,AAAA'
  it('are never in the synced copy, and survive a newer version from another device', async () => {
    const phone = await seeded()
    const debt = await phone.debts.add({ personId: 1, kind: 'gave', amount: 5, date: '2026-12-01T10:00', createdAt: 1, photo } as never)
    await phone.planned.add({ type: 'expense', amount: 5, accountId: 1, every: 'month', next: '2027-01-01', auto: false, active: true, photo } as never)
    await phone.investments.add({ name: 'Gold', kind: 'gold', invested: 1, value: 1, createdAt: 1, updatedAt: 1, photo } as never)
    const snap = await buildSnapshot(phone)
    expect(JSON.stringify(snap)).not.toContain('base64')

    const laptop = fresh()
    await applySnapshot(laptop, snap, true)
    expect(await laptop.debts.get(debt)).not.toHaveProperty('hasPhoto')
    await new Promise((r) => setTimeout(r, 5))
    await laptop.debts.update(debt, { amount: 9 })
    await sync(laptop, phone)
    expect(await phone.debts.get(debt)).toMatchObject({ amount: 9, photo })
  })
})
