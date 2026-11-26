/** Loan EMI and SIP (monthly investing) maths — standard formulas, same as banks and fund houses use. */

export interface EmiYear {
  year: number
  principal: number
  interest: number
  balance: number
}

/** EMI = P·r·(1+r)^n / ((1+r)^n − 1), r = monthly rate, n = months */
export function emi(principal: number, annualRate: number, months: number) {
  if (!(principal > 0) || !(months > 0)) return { emi: 0, interest: 0, total: 0, years: [] as EmiYear[] }
  const r = annualRate / 12 / 100
  const pay = r === 0 ? principal / months : (principal * r * (1 + r) ** months) / ((1 + r) ** months - 1)
  // amortisation, summed per year
  const years: EmiYear[] = []
  let bal = principal
  for (let m = 1; m <= months; m++) {
    const int = bal * r
    const prin = Math.min(bal, pay - int)
    bal = Math.max(0, bal - prin)
    const y = Math.ceil(m / 12)
    if (!years[y - 1]) years[y - 1] = { year: y, principal: 0, interest: 0, balance: 0 }
    years[y - 1].principal += prin
    years[y - 1].interest += int
    years[y - 1].balance = bal
  }
  const total = pay * months
  return { emi: pay, interest: total - principal, total, years }
}

/** paying a little extra every month: how much interest it saves and how much sooner the loan ends */
export function prepay(principal: number, annualRate: number, months: number, extra: number) {
  const base = emi(principal, annualRate, months)
  if (!(extra > 0) || !base.emi) return { saved: 0, monthsSooner: 0 }
  const r = annualRate / 12 / 100
  let bal = principal
  let m = 0
  let interest = 0
  while (bal > 0.01 && m < months * 2) {
    const int = bal * r
    interest += int
    bal = bal + int - (base.emi + extra)
    m++
  }
  return { saved: Math.max(0, base.interest - interest), monthsSooner: Math.max(0, months - m) }
}

export interface SipYear {
  year: number
  invested: number
  value: number
}

/**
 * SIP future value: invest `monthly` at the start of every month, growing at `annualReturn` %;
 * `stepUp` % raises the monthly amount once a year.
 */
export function sip(monthly: number, annualReturn: number, years: number, stepUp = 0) {
  const i = annualReturn / 12 / 100
  let bal = 0
  let invested = 0
  let c = monthly
  const out: SipYear[] = []
  for (let m = 1; m <= Math.round(years * 12); m++) {
    bal = (bal + c) * (1 + i)
    invested += c
    if (m % 12 === 0) {
      out.push({ year: m / 12, invested, value: bal })
      c *= 1 + stepUp / 100
    }
  }
  return { value: bal, invested, gains: bal - invested, years: out }
}

/** monthly SIP needed to reach `target` in `years` */
export function sipForGoal(target: number, annualReturn: number, years: number) {
  const n = Math.round(years * 12)
  if (!(target > 0) || !n) return 0
  const i = annualReturn / 12 / 100
  return i === 0 ? target / n : target / ((((1 + i) ** n - 1) / i) * (1 + i))
}

/** one-time investment, compounded yearly */
export function lumpsum(amount: number, annualReturn: number, years: number) {
  const value = amount * (1 + annualReturn / 100) ** years
  return { value, invested: amount, gains: value - amount }
}
