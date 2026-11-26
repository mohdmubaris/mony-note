import { describe, expect, it } from 'vitest'
import { hashOf, newSpaceKey, open, opaqueId, seal, unwrap, wrapFor, type Identity } from '../src/lib/spaceCrypto'
import { buildShareItems, defaultSharing } from '../src/lib/spaces'
import type { AppData } from '../src/store'
import type { Account, Category, Space, Transaction } from '../src/types'

const ECDH = { name: 'ECDH', namedCurve: 'P-256' } as const
async function identity(): Promise<Identity> {
  const kp = await crypto.subtle.generateKey(ECDH, true, ['deriveKey'])
  return { pub: await crypto.subtle.exportKey('jwk', kp.publicKey), priv: await crypto.subtle.exportKey('jwk', kp.privateKey) }
}

describe('shared space encryption', () => {
  it('the space key is delivered only to the intended member', async () => {
    const alice = await identity()
    const bob = await identity()
    const eve = await identity()
    const key = await newSpaceKey()
    const forBob = await wrapFor(key, bob.pub, 1)
    expect(await unwrap(forBob, bob)).toBe(key)
    await expect(unwrap(forBob, eve)).rejects.toBeTruthy() // an outsider can't open it
    expect(JSON.stringify(forBob)).not.toContain(key) // the key never appears in clear
    void alice
  })

  it('items are unreadable without the key and tamper-proof', async () => {
    const key = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    const other = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    const s = await seal(key, { kind: 'tx', amount: 45.5, note: 'Dinner' })
    expect(s.ct).not.toContain('Dinner')
    expect(await open(key, s)).toEqual({ kind: 'tx', amount: 45.5, note: 'Dinner' })
    await expect(open(other, s)).rejects.toBeTruthy()
    const tampered = { ...s, ct: s.ct.slice(0, -4) + 'AAAA' }
    await expect(open(key, tampered)).rejects.toBeTruthy()
  })

  it('item ids are opaque and stable', async () => {
    const a = await opaqueId('k', 'uid1', 'tx:5')
    expect(a).toBe(await opaqueId('k', 'uid1', 'tx:5'))
    expect(a).not.toContain('tx')
    expect(await hashOf({ a: 1 })).toBe(await hashOf({ a: 1 }))
  })
})

// ───────── asymmetric sharing: only what I chose leaves my device ─────────
const cats: Category[] = [
  { id: 1, name: 'Groceries', emoji: '🛒', color: '#0f0', kind: 'expense', order: 0 },
  { id: 2, name: 'Health', emoji: '💊', color: '#f00', kind: 'expense', order: 1 },
  { id: 3, name: 'Salary', emoji: '💵', color: '#0f0', kind: 'income', order: 0 },
]
const acc: Account = { id: 1, name: 'Bank', emoji: '🏦', color: '', kind: 'bank', openingBalance: 1000, order: 0, createdAt: 0 }
const tx = (p: Partial<Transaction>): Transaction => ({ type: 'expense', amount: 10, date: '2026-11-20T10:00', accountId: 1, source: 'manual', createdAt: 0, ...p })
const txs = [
  tx({ id: 1, amount: 120, categoryId: 1, note: 'Carrefour' }),
  tx({ id: 2, amount: 80, categoryId: 2, note: 'Pharmacy — private' }),
  tx({ id: 3, type: 'income', amount: 5000, categoryId: 3 }),
  tx({ id: 4, amount: 50, categoryId: 1, date: '2026-09-01T10:00' }), // before "since"
  tx({ id: 5, type: 'saving', amount: 300 }),
]
const data = {
  txs,
  accounts: [acc],
  accMap: new Map([[1, acc]]),
  catMap: new Map(cats.map((c) => [c.id!, c])),
  people: [],
  debts: [],
  goals: [],
  settings: {},
} as unknown as AppData
const space = (sharing: Partial<Space['sharing']>): Space => ({
  id: 's',
  name: 'Us',
  emoji: '💑',
  kind: 'couple',
  ownerId: 'me',
  myUid: 'me',
  members: [{ uid: 'me', name: 'Me', role: 'owner' }],
  keyVersion: 1,
  sharing: { ...defaultSharing('couple'), since: '2026-11-01', ...sharing },
  mine: { budgets: [], goals: [], contribs: [] },
  joinedAt: 0,
})
const txItems = (s: Space) => buildShareItems(s, data, 'Me').filter((i) => i.data.kind === 'tx').map((i) => i.data as { amount: number; note?: string; type: string })

describe('what I share (asymmetric choices)', () => {
  it('expenses only, from the chosen date', () => {
    const t = txItems(space({ income: false, savings: false }))
    expect(t.map((x) => x.amount).sort()).toEqual([120, 80].sort())
  })
  it('only chosen categories (e.g. hide Health)', () => {
    expect(txItems(space({ income: false, savings: false, categories: ['Groceries'] })).map((x) => x.amount)).toEqual([120])
  })
  it('income and savings are shared only when switched on', () => {
    const types = txItems(space({ income: true, savings: true })).map((x) => x.type)
    expect(types).toContain('income')
    expect(types).toContain('saving')
  })
  it('"amounts only" removes notes and merchants', () => {
    expect(txItems(space({ details: 'amounts' })).every((x) => x.note === undefined)).toBe(true)
  })
  it('paused = no money data at all', () => {
    const all = buildShareItems(space({ paused: true }), data, 'Me')
    expect(all.some((i) => ['tx', 'account', 'ledger', 'goal'].includes(i.data.kind))).toBe(false)
  })
  it('account balances only for chosen accounts', () => {
    expect(buildShareItems(space({ accounts: [] }), data, 'Me').some((i) => i.data.kind === 'account')).toBe(false)
    expect(buildShareItems(space({ accounts: [1] }), data, 'Me').find((i) => i.data.kind === 'account')).toBeTruthy()
  })
  it('my sharing choices are published for transparency (with account names, not ids)', () => {
    const s = buildShareItems(space({ accounts: [1] }), data, 'Me').find((i) => i.data.kind === 'sharing')!.data as { s: { accounts: string[] } }
    expect(s.s.accounts).toEqual(['Bank'])
  })
})
