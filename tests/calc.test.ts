import { describe, expect, it } from 'vitest'
import { emi, lumpsum, prepay, sip, sipForGoal } from '../src/lib/calc'

describe('EMI calculator', () => {
  it('matches the standard formula (₹10 lakh, 10%, 20 years ≈ ₹9,650)', () => {
    const r = emi(1_000_000, 10, 240)
    expect(Math.round(r.emi)).toBe(9650)
    expect(Math.round(r.total)).toBe(Math.round(r.emi * 240))
    expect(r.years).toHaveLength(20)
    expect(r.years[19].balance).toBeLessThan(1)
    // principal paid back adds up to the loan
    expect(Math.round(r.years.reduce((s, y) => s + y.principal, 0))).toBe(1_000_000)
  })
  it('handles 0% interest', () => expect(emi(12000, 0, 12).emi).toBe(1000))
  it('paying extra saves interest and ends sooner', () => {
    const p = prepay(1_000_000, 10, 240, 1000)
    expect(p.saved).toBeGreaterThan(100_000)
    expect(p.monthsSooner).toBeGreaterThan(30)
  })
})

describe('SIP calculator', () => {
  it('₹5,000/month for 10 years at 12% ≈ ₹11.6 lakh (start-of-month)', () => {
    const r = sip(5000, 12, 10)
    expect(r.invested).toBe(600_000)
    expect(Math.round(r.value / 1000)).toBe(1162)
    expect(r.years).toHaveLength(10)
  })
  it('a yearly step-up grows it more', () => expect(sip(5000, 12, 10, 10).value).toBeGreaterThan(sip(5000, 12, 10).value))
  it('goal mode is the inverse of SIP', () => {
    const need = sipForGoal(1_000_000, 12, 10)
    expect(Math.round(sip(need, 12, 10).value)).toBe(1_000_000)
  })
  it('lumpsum compounds yearly', () => expect(Math.round(lumpsum(100_000, 10, 2).value)).toBe(121_000))
})
