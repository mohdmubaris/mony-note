import { describe, expect, it } from 'vitest'
import { afterQuiet, DEFAULT_PREFS, inQuiet, kindPref, notifPrefs, plan, type NotifPrefs } from '../src/lib/notify'
import type { AppData } from '../src/store'

const P = (x: Partial<NotifPrefs> = {}): NotifPrefs => ({ ...DEFAULT_PREFS, ...x, quiet: { ...DEFAULT_PREFS.quiet, ...(x.quiet ?? {}) } })
const now = new Date(2026, 10, 26, 12, 0)
const data = (over: Partial<AppData> = {}) =>
  ({
    settings: { currency: 'AED' },
    people: [{ id: 1, name: 'Sara', color: '', createdAt: 1 }],
    debts: [{ id: 1, personId: 1, kind: 'gave', amount: 200, date: '2026-11-01T10:00', dueDate: '2026-11-28', createdAt: 1 }],
    planned: [{ id: 1, type: 'expense', amount: 3000, accountId: 1, note: 'Rent', every: 'month', next: '2026-12-01', auto: false, active: true }],
    txs: [],
    goals: [],
    ...over,
  }) as unknown as AppData

describe('notifications', () => {
  it('quiet hours across midnight', () => {
    const p = P({ quiet: { on: true, start: '22:00', end: '07:00' } })
    expect(inQuiet(p, new Date(2026, 10, 26, 23, 30))).toBe(true)
    expect(inQuiet(p, new Date(2026, 10, 27, 6, 59))).toBe(true)
    expect(inQuiet(p, new Date(2026, 10, 27, 9, 0))).toBe(false)
    expect(afterQuiet(p, new Date(2026, 10, 26, 23, 30)).getHours()).toBe(7)
  })
  it('defaults: everything on, Soft sound, daily check at 8 pm', () => {
    const p = notifPrefs({})
    expect(kindPref(p, 'bills')).toMatchObject({ on: true, ts: true, sound: 'mn_soft' })
    expect(kindPref(p, 'daily').on).toBe(true)
    expect(p.dailyAt).toBe('20:00')
    expect(kindPref(notifPrefs({ dailyReminder: false }), 'daily').on).toBe(false) // old switch still respected
  })
  it('plans money-due and planned-payment alerts for when the app is closed', () => {
    const list = plan(data(), P(), now)
    const friend = list.find((x) => x.kind === 'friends')!
    expect(friend.title).toMatch(/Sara should pay you back/)
    expect(friend.at.getDate()).toBe(28)
    expect(friend.at.getHours()).toBe(9)
    expect(list.find((x) => x.kind === 'planned')!.title).toMatch(/Rent/)
    const daily = list.find((x) => x.kind === 'daily')!
    expect(daily.repeat).toMatchObject({ hour: 20, minute: 0 })
    expect(daily.title).toMatch(/entered your spendings/)
    expect(list.find((x) => x.kind === 'summary')!.repeat).toBeTruthy()
  })
  it('a kind that is off is not scheduled; quiet hours move normal alerts', () => {
    const off = plan(data(), P({ kinds: { friends: { on: false, ts: true } } }), now)
    expect(off.some((x) => x.kind === 'friends')).toBe(false)
    // 09:00 inside quiet hours 08:00–10:00: normal → moved to 10:00, Time Sensitive → stays at 09:00
    const q = P({ quiet: { on: true, start: '08:00', end: '10:00' }, kinds: { friends: { on: true, ts: false }, planned: { on: true, ts: true } } })
    const l = plan(data(), q, now)
    expect(l.find((x) => x.kind === 'friends')!.at.getHours()).toBe(10)
    expect(l.find((x) => x.kind === 'planned')!.at.getHours()).toBe(9)
  })
})
