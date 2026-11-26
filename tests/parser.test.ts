import { describe, expect, it } from 'vitest'
import { applyRule, merchantKey, parseMessage, type ParserRule } from '../src/lib/parser'

describe('bank SMS / email parser', () => {
  const cases: [string, string, Partial<ReturnType<typeof parseMessage>>][] = [
    ['UAE card purchase', 'Purchase of AED 45.50 with Card ending 1234 at CARREFOUR DUBAI on 25/11/2026. Avl Bal AED 2,310.20', { type: 'expense', amount: 45.5, currency: 'AED', merchant: 'Carrefour Dubai', mask: '1234', balance: 2310.2 }],
    ['India UPI debit', 'Rs.500.00 debited from a/c XX4521 on 12-03-26 to VPA swiggy@icici. Avl bal Rs 12,340.00', { type: 'expense', amount: 500, currency: 'INR', mask: '4521', balance: 12340 }],
    ['Salary credit', 'Your account XXXX7788 has been credited with INR 25,000.00 on 01-Nov (Salary). Available balance INR 61,200.00', { type: 'income', amount: 25000, currency: 'INR', mask: '7788', balance: 61200 }],
    ['ATM withdrawal', 'Cash withdrawal of AED 1,000.00 from ATM at Mall of the Emirates using card ending 9912. Available balance AED 4,500.00', { type: 'withdrawal', amount: 1000, mask: '9912', balance: 4500 }],
    ['Money received (USD)', "You've received $120.00 from John Smith", { type: 'income', amount: 120, currency: 'USD', merchant: 'John Smith' }],
    ['Subscription debit', 'Dear Customer, AED 39.00 has been debited from your account 1023 for NETFLIX.COM. Ref 88231', { type: 'expense', amount: 39, merchant: 'Netflix.Com' }],
    ['Refund', 'Refund of AED 120.00 from AMAZON.AE has been credited to your card ending 1234', { type: 'deposit', amount: 120 }],
  ]
  for (const [name, sms, want] of cases) {
    it(name, () => expect(parseMessage(sms, [])).toMatchObject(want))
  }

  it('ignores OTP / verification messages', () => {
    const p = parseMessage('Your OTP for transaction of AED 300 is 482910. Do not share.', [])
    expect(p.amount).toBeUndefined()
  })

  it('does not take the "available balance" as the amount', () => {
    const p = parseMessage('Avl Bal AED 9,999.00. Purchase of AED 15.00 at ENOC', [])
    expect(p.amount).toBe(15)
  })

  it('admin-defined format wins over built-in detection', () => {
    const rule: ParserRule = { name: 'ADCB', match: 'ADCB', pattern: 'AED\\s?(?<amount>[\\d,.]+).*?card ending (?<card>\\d{4}) at (?<merchant>[A-Z0-9 &.\\-]+?)(?: on|\\.)', type: 'expense', currency: 'AED', active: true }
    const p = parseMessage('ADCB: AED 245.00 spent on your card ending 4321 at LULU HYPERMARKET on 25-Nov.', [rule])
    expect(p).toMatchObject({ amount: 245, mask: '4321', merchant: 'Lulu Hypermarket', confidence: 1 })
  })

  it('a broken admin regex is ignored safely', () => {
    expect(applyRule('AED 10', { name: 'bad', match: '', pattern: '(?<amount>[', type: 'expense', active: true })).toBeNull()
  })

  it('merchant keys are stable for learning', () => {
    expect(merchantKey('Carrefour Dubai')).toBe(merchantKey('CARREFOUR-DUBAI'))
  })
})
