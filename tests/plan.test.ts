import { describe, expect, it } from 'vitest'
import { DAY, DEFAULT_PLAN, GRACE, LEGACY_PRO_BEFORE, planState } from '../src/lib/plan'

const now = Date.UTC(2027, 2, 1)
const live = { ...DEFAULT_PLAN, checkoutUrl: 'https://buy.example.com/pro' }
const times = (n: number, at = now - DAY) => Array.from({ length: n }, () => at)

describe('free trial & Mony Note Pro', () => {
  it('free while under 90 days and under 500 entries', () => {
    const p = planState({ now, cfg: live, trialStart: now - 10 * DAY, entryTimes: times(100) })
    expect(p).toMatchObject({ status: 'trial', daysLeft: 80, entriesLeft: 400 })
  })
  it('locks after 90 days', () => {
    expect(planState({ now, cfg: live, trialStart: now - 91 * DAY, entryTimes: times(10) })).toMatchObject({ status: 'locked', reason: 'time' })
  })
  it('locks at 500 entries, whichever comes first', () => {
    expect(planState({ now, cfg: live, trialStart: now - 5 * DAY, entryTimes: times(500) })).toMatchObject({ status: 'locked', reason: 'entries' })
  })
  it('never locks while there is no way to pay (no payment link / switched off)', () => {
    expect(planState({ now, cfg: DEFAULT_PLAN, trialStart: now - 200 * DAY, entryTimes: times(900) }).status).toBe('trial')
    expect(planState({ now, cfg: { ...live, enabled: false }, trialStart: now - 200 * DAY, entryTimes: [] }).status).toBe('trial')
  })
  it('entries from before the trial started do not count', () => {
    const p = planState({ now, cfg: live, trialStart: now - 5 * DAY, entryTimes: times(600, now - 400 * DAY) })
    expect(p.entries).toBe(0)
  })
  it("the server's earlier trial start wins (reinstalling can't restart it)", () => {
    const p = planState({ now, cfg: live, trialStart: now - DAY, entryTimes: [], ent: { trialStart: now - 95 * DAY } })
    expect(p.status).toBe('locked')
  })
  it('paid Pro unlocks, with a few days of grace after the paid date', () => {
    expect(planState({ now, cfg: live, trialStart: now - 200 * DAY, entryTimes: times(900), ent: { proUntil: now + 10 * DAY } }).status).toBe('pro')
    expect(planState({ now, cfg: live, trialStart: now - 200 * DAY, entryTimes: [], ent: { proUntil: now - GRACE + DAY } }).status).toBe('pro')
    expect(planState({ now, cfg: live, trialStart: now - 200 * DAY, entryTimes: [], ent: { proUntil: now - GRACE - DAY } }).status).toBe('locked')
  })
  it('people who donated for "Pro for life" before subscriptions keep it', () => {
    expect(planState({ now, cfg: live, trialStart: now - 200 * DAY, entryTimes: [], legacy: { since: LEGACY_PRO_BEFORE - DAY } })).toMatchObject({ status: 'pro', lifetime: true })
    expect(planState({ now, cfg: live, trialStart: now - 200 * DAY, entryTimes: [], legacy: { since: LEGACY_PRO_BEFORE + DAY } }).status).toBe('locked')
  })
})

describe('App Store / Google Play subscriptions', () => {
  const base = { now, cfg: DEFAULT_PLAN, trialStart: now - 200 * DAY, entryTimes: [] as number[] }
  it('once the stores are set up, an expired trial locks', () => {
    expect(planState({ ...base, storeReady: true }).status).toBe('locked')
    expect(planState({ ...base, storeReady: false }).status).toBe('trial')
  })
  it('a monthly or yearly store subscription unlocks', () => {
    expect(planState({ ...base, storeReady: true, store: { proUntil: now + 300 * DAY, source: 'store' } })).toMatchObject({ status: 'pro', lifetime: false })
  })
  it('an expired store subscription locks again (after the grace days)', () => {
    expect(planState({ ...base, storeReady: true, store: { proUntil: now - 10 * DAY } }).status).toBe('locked')
  })
  it('Pro for life given by the admin always wins', () => {
    expect(planState({ ...base, storeReady: true, ent: { lifetime: true } })).toMatchObject({ status: 'pro', lifetime: true })
  })
})
