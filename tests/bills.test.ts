import { describe, expect, it } from 'vitest'
import { daysUntil, dueLabel, monthlyCost, nextDue, reminderTexts, remindOf, upcoming } from '../src/lib/bills'
import type { Planned } from '../src/types'

const base: Planned = { id: 1, type: 'expense', amount: 50, accountId: 1, every: 'month', next: '2026-01-31', auto: false, active: true }
const money = (n: number) => `AED ${n}`

describe('bills & subscriptions', () => {
  it('monthly due day survives short months (31st → 28th → 31st)', () => {
    const feb = nextDue({ ...base, day: 31 })
    expect(feb).toBe('2026-02-28')
    expect(nextDue({ ...base, next: feb, day: 31 })).toBe('2026-03-31')
  })
  it('yearly and weekly move correctly', () => {
    expect(nextDue({ ...base, every: 'year', next: '2026-03-10' })).toBe('2027-03-10')
    expect(nextDue({ ...base, every: 'week', next: '2026-03-10' })).toBe('2026-03-17')
  })
  it('days until and friendly labels', () => {
    expect(daysUntil('2026-05-12', '2026-05-10')).toBe(2)
    expect(dueLabel(0, '2026-05-10')).toBe('Due today')
    expect(dueLabel(1, '2026-05-11')).toBe('Tomorrow')
    expect(dueLabel(-3, '2026-05-07')).toBe('3 days overdue')
  })
  it('upcoming: active only, soonest first, overdue included', () => {
    const list = upcoming(
      [
        { ...base, id: 1, next: '2026-05-20' },
        { ...base, id: 2, next: '2026-05-08' },
        { ...base, id: 3, next: '2026-05-12', active: false },
        { ...base, id: 4, next: '2026-09-01' },
      ],
      30,
      '2026-05-10',
    )
    expect(list.map((x) => x.p.id)).toEqual([2, 1])
  })
  it('monthly cost normalises yearly and weekly, skips income', () => {
    const c = monthlyCost([
      { ...base, amount: 120, every: 'year' },
      { ...base, amount: 30 },
      { ...base, type: 'income', amount: 5000 },
    ])
    expect(Math.round(c)).toBe(40)
  })
  it('default reminders depend on the kind', () => {
    expect(remindOf({ ...base, kind: 'card' })).toEqual([3, 0])
    expect(remindOf({ ...base, kind: 'subscription' })).toEqual([1])
    expect(remindOf({ ...base, kind: 'card', remind: [7] })).toEqual([7])
  })
  it('card, trial and subscription reminder wording', () => {
    expect(reminderTexts({ ...base, kind: 'card', note: 'Visa', varies: true, remind: [3] }, money)[0].title).toBe('💳 Visa payment due in 3 days')
    expect(reminderTexts({ ...base, kind: 'subscription', note: 'Netflix', trial: true, remind: [1] }, money)[0].title).toBe('Netflix free trial ends tomorrow')
    expect(reminderTexts({ ...base, kind: 'subscription', note: 'Spotify', remind: [1] }, money)[0].body).toContain('AED 50')
  })
})
