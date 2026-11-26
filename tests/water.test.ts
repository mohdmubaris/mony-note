import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_WATER, dueWebReminder, fmtWater, pace, slots, streak, suggestGoal, toMl, waterTip } from '../src/lib/water'
import type { WaterLog, WaterSettings } from '../src/types'

const at = (y: number, m: number, d: number, h: number, min = 0) => new Date(y, m - 1, d, h, min).getTime()
const W = (p: Partial<WaterSettings> = {}): WaterSettings => ({ ...DEFAULT_WATER, ...p, reminders: { ...DEFAULT_WATER.reminders, ...(p.reminders ?? {}) } })

beforeEach(() => localStorage.clear())

describe('water tracker', () => {
  it('suggests a goal from weight, activity and heat', () => {
    expect(suggestGoal(70)).toBe(2300) // 70 × 33 = 2310 → 2300
    expect(suggestGoal(70, 'high', true)).toBe(3300)
    expect(suggestGoal(undefined)).toBe(2000)
    expect(suggestGoal(30)).toBe(1500) // never below 1.5 L
    expect(suggestGoal(140, 'high', true)).toBe(4500) // never above 4.5 L
  })
  it('formats ml, litres and ounces', () => {
    expect(fmtWater(250, 'ml')).toBe('250 ml')
    expect(fmtWater(1500, 'ml')).toBe('1.5 L')
    expect(fmtWater(2000, 'ml')).toBe('2 L')
    expect(fmtWater(250, 'oz')).toBe('8 oz')
    expect(toMl(8, 'oz')).toBe(237)
  })
  it('knows if you are on pace through your active hours', () => {
    const w = W({ goal: 2000, reminders: { ...DEFAULT_WATER.reminders, start: '08:00', end: '22:00' } })
    const noon = new Date(2026, 10, 26, 15, 0) // halfway through 08:00–22:00
    expect(pace(w, 1000, noon).status).toBe('on')
    expect(pace(w, 300, noon).status).toBe('behind')
    expect(pace(w, 1600, noon).status).toBe('ahead')
    expect(pace(w, 2000, noon).status).toBe('done')
  })
  it('counts the streak of days the goal was reached', () => {
    const logs: WaterLog[] = [
      { at: at(2026, 11, 23, 10), ml: 2000 },
      { at: at(2026, 11, 24, 10), ml: 1200 },
      { at: at(2026, 11, 24, 18), ml: 900 },
      { at: at(2026, 11, 25, 9), ml: 2500 },
      { at: at(2026, 11, 26, 9), ml: 300 }, // today, not done yet
    ]
    expect(streak(logs, 2000, new Date(2026, 10, 26, 12))).toBe(3)
    expect(streak([...logs, { at: at(2026, 11, 26, 11), ml: 1800 }], 2000, new Date(2026, 10, 26, 12))).toBe(4)
  })
  it('makes reminder times between start and end', () => {
    expect(slots(W({ reminders: { ...DEFAULT_WATER.reminders, start: '08:00', end: '12:00', every: 120 } }))).toEqual([
      { h: 8, m: 0 },
      { h: 10, m: 0 },
      { h: 12, m: 0 },
    ])
  })
  it('smart web reminder: not right after a drink, not after the goal, not outside hours', () => {
    const w = W({ goal: 1000, reminders: { on: true, start: '08:00', end: '22:00', every: 60, smart: true } })
    const now = new Date(2026, 10, 26, 14, 0)
    expect(dueWebReminder(w, [{ at: now.getTime() - 20 * 60000, ml: 250 }], now)).toBe(false) // drank 20 min ago
    expect(dueWebReminder(w, [{ at: now.getTime() - 3 * 3600000, ml: 250 }], now)).toBe(true)
    expect(dueWebReminder(w, [{ at: now.getTime() - 3 * 3600000, ml: 250 }], new Date(now.getTime() + 60000))).toBe(false) // just reminded
    localStorage.clear()
    expect(dueWebReminder(w, [{ at: now.getTime() - 3 * 3600000, ml: 1200 }], now)).toBe(false) // goal reached
    expect(dueWebReminder(w, [], new Date(2026, 10, 26, 23, 30))).toBe(false) // night
  })
  it('gives a useful tip', () => {
    const w = W({ goal: 2000 })
    expect(waterTip(w, [], new Date(2026, 10, 26, 8, 30)).text).toMatch(/Start the day/)
    expect(waterTip(w, [{ at: at(2026, 11, 26, 9), ml: 200 }], new Date(2026, 10, 26, 18)).text).toMatch(/behind/)
  })
})
