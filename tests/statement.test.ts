import { describe, expect, it } from 'vitest'
import { readStatement, statementLink, summarize } from '../src/lib/ledger'
import type { Debt, Person } from '../src/types'

describe('shared history link', () => {
  it('carries the whole history inside the link and reads back exactly', async () => {
    const person: Person = { id: 7, name: 'Rinas', color: '#000', createdAt: 1 }
    const debts: Debt[] = [
      { id: 1, personId: 7, kind: 'gave', amount: 500, date: '2026-11-02T10:00', note: 'Rent share', dueDate: '2026-11-20', createdAt: 1 },
      { id: 2, personId: 7, kind: 'got', amount: 200, date: '2026-11-15T10:00', createdAt: 2 },
      { id: 3, personId: 99, kind: 'gave', amount: 9999, date: '2026-11-16T10:00', note: 'someone else', createdAt: 3 },
    ]
    const link = await statementLink(summarize(person, debts), debts, 'Mubaris')
    expect(link).toMatch(/^https:\/\/mony-note\.web\.app\/#st=[A-Za-z0-9_-]+$/)
    const st = (await readStatement(link.slice(link.indexOf('#'))))!
    expect(st.f).toBe('Mubaris')
    expect(st.t).toBe('Rinas')
    expect(st.b).toBe(300)
    expect(st.e).toEqual([
      ['2026-11-15', 'r', 200],
      ['2026-11-02', 'g', 500, 'Rent share', '2026-11-20'],
    ])
    expect(JSON.stringify(st)).not.toContain('someone else') // only this friend's entries
  })
  it('a broken link shows a friendly error instead of crashing', async () => {
    expect(await readStatement('#st=not-a-real-link')).toBeNull()
  })
})
