import { describe, expect, it } from 'vitest'
import { evalAmount } from '../src/components/TxSheet'

describe('keypad sums', () => {
  it('adds and subtracts', () => {
    expect(evalAmount('12.5+3-1')).toBe(14.5)
    expect(evalAmount('100')).toBe(100)
    expect(evalAmount('20+')).toBe(20)
    expect(evalAmount('0.1+0.2')).toBe(0.3)
  })
  it('never goes negative and handles empty', () => {
    expect(evalAmount('5-10')).toBe(0)
    expect(evalAmount('')).toBe(0)
  })
})