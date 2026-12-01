import { describe, expect, it } from 'vitest'
import { canAddEntries, cleanPlan, DAY, DEFAULT_PLAN, GRACE, LEGACY_PRO_BEFORE, planState } from '../src/lib/plan'

const now = Date.UTC(2027, 2, 1)
const live = { ...DEFAULT_PLAN, checkoutUrl: 'https://buy.example.com/pro' }
const times = (n: number, at = now - DAY) => Array.from({ length: n }, () => at)

describe('free plan, ads & Money Note Pro', () => {
  it('no ads while under 60 days and under 300 entries', () => {
    const p = planState({ now, cfg: live, trialStart: now - 10 * DAY, entryTimes: times(299) })
    expect(p.status).toBe('trial')
    expect(p.ads).toBe(false)
    expect(p.entriesLeft).toBe(1)
  })
  it('ads after 60 days', () => {
    const p = planState({ now, cfg: live, trialStart: now - 61 * DAY, entryTimes: times(3) })
    expect(p.status).toBe('ads')
    expect(p.reason).toBe('time')
    expect(canAddEntries(p)).toBe(true)
  })
  it('ads at 300 entries, whichever comes first', () => {
    const p = planState({ now, cfg: live, trialStart: now - 2 * DAY, entryTimes: times(300) })
    expect(p.status).toBe('ads')
    expect(p.reason).toBe('entries')
  })
  it('at 1,000 entries new entries need Pro (still free with ads to view)', () => {
    const p = planState({ now, cfg: live, trialStart: now - 2 * DAY, entryTimes: times(1000) })
    expect(p.status).toBe('locked')
    expect(p.ads).toBe(true)
    expect(canAddEntries(p)).toBe(false)
    expect(planState({ now, cfg: live, trialStart: now - 2 * DAY, entryTimes: times(999) }).limitLeft).toBe(1)
  })
  it('no entry limit while there is no way to pay (ads still show)', () => {
    const p = planState({ now, cfg: DEFAULT_PLAN, trialStart: now - 2 * DAY, entryTimes: times(5000), storeReady: false })
    expect(p.status).toBe('ads')
    expect(canAddEntries(p)).toBe(true)
  })
  it('switched off in the admin panel: no ads, no limit', () => {
    const p = planState({ now, cfg: { ...live, enabled: false }, trialStart: now - 400 * DAY, entryTimes: times(5000) })
    expect(p.status).toBe('trial')
    expect(p.ads).toBe(false)
  })
  it('entries from before the plan started do not count', () => {
    const p = planState({ now, cfg: live, trialStart: now - 2 * DAY, entryTimes: times(2000, now - 30 * DAY) })
    expect(p.entries).toBe(0)
  })
  it("the server's earlier start wins (reinstalling can't restart the ad-free time)", () => {
    const p = planState({ now, cfg: live, trialStart: now, entryTimes: [], ent: { trialStart: now - 70 * DAY } })
    expect(p.status).toBe('ads')
  })
  it('paid Pro: no ads, no limit, with a few days of grace after the paid date', () => {
    const p = planState({ now, cfg: live, trialStart: now - 400 * DAY, entryTimes: times(5000), ent: { proUntil: now - GRACE + DAY } })
    expect(p.status).toBe('pro')
    expect(p.ads).toBe(false)
    expect(planState({ now, cfg: live, trialStart: now - 400 * DAY, entryTimes: times(5000), ent: { proUntil: now - GRACE - DAY } }).status).toBe('locked')
  })
  it('people who donated for "Pro for life" before subscriptions keep it', () => {
    const p = planState({ now, cfg: live, trialStart: now - 400 * DAY, entryTimes: times(5000), legacy: { since: LEGACY_PRO_BEFORE - DAY } })
    expect(p.status).toBe('pro')
    expect(p.lifetime).toBe(true)
    expect(planState({ now, cfg: live, trialStart: now - 400 * DAY, entryTimes: times(5000), legacy: { since: LEGACY_PRO_BEFORE + DAY } }).status).toBe('locked')
  })
  it('old admin settings (90 days / 500 entries) are ignored; the new defaults apply', () => {
    const c = cleanPlan({ trialDays: 90, freeEntries: 500 } as never)
    expect(c.adFreeDays).toBe(60)
    expect(c.adFreeEntries).toBe(300)
    expect(c.limitEntries).toBe(1000)
  })
})

describe('App Store / Google Play subscriptions', () => {
  const stores = { ...DEFAULT_PLAN }
  it('once the stores are set up, the entry limit applies', () => {
    const p = planState({ now, cfg: stores, trialStart: now - 2 * DAY, entryTimes: times(1000), storeReady: true })
    expect(p.status).toBe('locked')
  })
  it('a monthly or yearly store subscription removes ads and the limit', () => {
    const p = planState({ now, cfg: stores, trialStart: now - 2 * DAY, entryTimes: times(1000), storeReady: true, store: { proUntil: now + 20 * DAY, source: 'store' } })
    expect(p.status).toBe('pro')
  })
  it('an expired store subscription brings the ads back (after the grace days)', () => {
    const p = planState({ now, cfg: stores, trialStart: now - 200 * DAY, entryTimes: times(10), storeReady: true, store: { proUntil: now - GRACE - DAY } })
    expect(p.status).toBe('ads')
  })
  it('Pro for life given by the admin always wins', () => {
    const p = planState({ now, cfg: stores, trialStart: now - 400 * DAY, entryTimes: times(5000), storeReady: true, ent: { lifetime: true } })
    expect(p.lifetime).toBe(true)
  })
})
