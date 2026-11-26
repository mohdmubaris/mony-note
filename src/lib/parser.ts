import type { ParsedMessage, TxType } from '../types'

/**
 * Parses bank / wallet SMS and emails into a transaction suggestion.
 * Works with common formats from UAE, India, GCC, US and UK banks, e.g.
 *  "Purchase of AED 45.50 with Card ending 1234 at CARREFOUR DUBAI. Avl Bal AED 2,310.20"
 *  "Rs.500.00 debited from a/c XX4521 on 12-03-26 to VPA swiggy@icici"
 *  "Your account XXXX7788 has been credited with INR 25,000.00 (Salary)"
 *  "You've received $120 from John Smith"
 */

const CURRENCIES = [
  'AED', 'INR', 'RS', 'USD', 'SAR', 'QAR', 'OMR', 'KWD', 'BHD', 'EUR', 'GBP', 'PKR', 'EGP', 'JOD',
  'درهم', '₹', '$', '€', '£', 'DHS', 'DH',
]
const CUR_RE = CURRENCIES.map((c) => c.replace(/[$.]/g, '\\$&')).join('|')

// "AED 1,234.50" | "Rs.500" | "₹ 99" | "1,234.50 AED"
const AMOUNT_BEFORE = new RegExp(`(${CUR_RE})\\.?\\s?([0-9][0-9,]*(?:\\.[0-9]{1,3})?)`, 'gi')
const AMOUNT_AFTER = new RegExp(`([0-9][0-9,]*(?:\\.[0-9]{1,3})?)\\s?(${CUR_RE})\\b`, 'gi')

const DEBIT = /\b(debited|debit|spent|purchase[d]?|paid|payment of|sent|withdrawn|withdrawal|deducted|charged|txn of|transaction of|pos|transferred to|dr\b|bill paid|auto-?debit|emi)/i
const CREDIT = /\b(credited|credit(?!\s*card)|received|deposited|deposit|refund(?:ed)?|cashback|salary|reversed|added to|transferred from|cr\b)/i
const ATM = /\b(atm|cash withdrawal|withdrawn at|cash wdl)/i
const BALANCE_HINT = /(avl\.?|available|avail\.?|a\/c bal|bal(?:ance)?)\s*(?:bal(?:ance)?)?\s*(?:is|:)?\s*$/i
const OTP = /\b(otp|one[- ]time password|verification code)\b/i

const MASK = /(?:card|a\/c|ac|acct|account|ending(?: with)?|xx+|\*+)\s*(?:no\.?\s*)?(?:ending\s*)?(?:with\s*)?[x*]*\s*(\d{3,4})\b/i

const MERCHANT_PATTERNS = [
  /\bat\s+([A-Za-z0-9&'.\- ]{2,40}?)(?=\s+(?:on|dated|for|with|using|via|ref|avl|available|\.|,)|[.,]|$)/i,
  /\bto\s+(?:VPA\s+)?([A-Za-z0-9@&'.\- ]{2,40}?)(?=\s+(?:on|dated|for|ref|upi|avl|from|\.|,)|[.,]|$)/i,
  /\bfrom\s+([A-Za-z0-9&'.\- ]{2,40}?)(?=\s+(?:on|dated|for|ref|upi|avl|to|\.|,)|[.,]|$)/i,
  /\binfo[:\-]\s*([A-Za-z0-9&'.\-/ ]{2,40})/i,
  /\bmerchant[:\-]?\s*([A-Za-z0-9&'.\- ]{2,40})/i,
  // "debited … for NETFLIX.COM" – only an UPPERCASE word after "for", to skip "for your purchase"
  /\bfor\s+([A-Z0-9][A-Z0-9&'.\-]{2,}(?:\s[A-Z0-9&'.\-]{2,}){0,3})(?=\s|[,.]\s|$)/,
]

function toNumber(s: string) {
  return parseFloat(s.replace(/,/g, ''))
}

function normalizeCurrency(c: string) {
  const u = c.toUpperCase()
  if (u === 'RS' || c === '₹') return 'INR'
  if (c === '$') return 'USD'
  if (c === '€') return 'EUR'
  if (c === '£') return 'GBP'
  if (u === 'DHS' || u === 'DH' || c === 'درهم') return 'AED'
  return u
}

interface Hit {
  amount: number
  currency: string
  index: number
  isBalance: boolean
}

/**
 * A bank format managed from the admin panel (Firestore /parserRules).
 * `pattern` is a regular expression with named groups:
 *   (?<amount>…) required · (?<currency>…) (?<merchant>…) (?<card>…) (?<balance>…) optional
 */
export interface ParserRule {
  id?: string
  name: string
  /** Text that identifies this bank's messages, e.g. "ADCB" (case-insensitive) */
  match: string
  pattern: string
  type: TxType
  currency?: string
  active: boolean
  updatedAt?: number
}

let remoteRules: ParserRule[] = []
export function setRemoteRules(r: ParserRule[]) {
  remoteRules = r.filter((x) => x.active)
}

export function applyRule(text: string, rule: ParserRule): ParsedMessage | null {
  try {
    if (rule.match && !text.toLowerCase().includes(rule.match.toLowerCase())) return null
    const m = text.match(new RegExp(rule.pattern, 'i'))
    const g = m?.groups
    if (!g?.amount) return null
    const amount = toNumber(g.amount)
    if (!amount) return null
    return {
      amount,
      currency: g.currency ? normalizeCurrency(g.currency) : rule.currency,
      type: rule.type,
      merchant: g.merchant ? cleanMerchant(g.merchant) : undefined,
      mask: g.card ? g.card.slice(-4) : undefined,
      balance: g.balance ? toNumber(g.balance) : undefined,
      confidence: 1,
    }
  } catch {
    return null // invalid regex from admin – ignore, fall back to built-in parser
  }
}

export function parseMessage(raw: string, rules: ParserRule[] = remoteRules): ParsedMessage {
  const text = raw.replace(/\s+/g, ' ').trim()
  const out: ParsedMessage = { confidence: 0 }
  if (!text || OTP.test(text)) return out
  for (const r of rules) {
    const hit = applyRule(text, r)
    if (hit) return hit
  }

  const hits: Hit[] = []
  for (const m of text.matchAll(AMOUNT_BEFORE)) {
    hits.push({ amount: toNumber(m[2]), currency: normalizeCurrency(m[1]), index: m.index ?? 0, isBalance: false })
  }
  for (const m of text.matchAll(AMOUNT_AFTER)) {
    const idx = m.index ?? 0
    if (hits.some((h) => Math.abs(h.index - idx) < 6)) continue
    hits.push({ amount: toNumber(m[1]), currency: normalizeCurrency(m[2]), index: idx, isBalance: false })
  }
  hits.sort((a, b) => a.index - b.index)
  for (const h of hits) {
    const before = text.slice(Math.max(0, h.index - 28), h.index)
    if (BALANCE_HINT.test(before) || /bal(ance)?[^a-z]{0,6}$/i.test(before)) h.isBalance = true
  }

  const main = hits.find((h) => !h.isBalance && h.amount > 0)
  const bal = hits.find((h) => h.isBalance)
  if (main) {
    out.amount = main.amount
    out.currency = main.currency
    out.confidence += 0.5
  }
  if (bal) out.balance = bal.amount

  // Decide the type by which keyword appears first
  const d = text.search(DEBIT)
  const c = text.search(CREDIT)
  let type: TxType | undefined
  if (d >= 0 && (c < 0 || d < c)) type = 'expense'
  else if (c >= 0) type = 'income'
  if (type === 'expense' && ATM.test(text)) type = 'withdrawal'
  if (type === 'income' && /\b(refund|reversed|cashback)/i.test(text)) type = 'deposit'
  if (type) {
    out.type = type
    out.confidence += 0.3
  }

  const mask = text.match(MASK)
  if (mask) out.mask = mask[1].slice(-4)

  for (const re of MERCHANT_PATTERNS) {
    const m = text.match(re)
    if (m) {
      const name = cleanMerchant(m[1])
      if (name && !/^(your|a\/c|ac|account|card|you|xx)/i.test(name)) {
        out.merchant = name
        out.confidence += 0.2
        break
      }
    }
  }
  out.confidence = Math.min(1, out.confidence)
  return out
}

function cleanMerchant(s: string) {
  return s
    .replace(/\b(on|dated|ref|upi|via)\b.*$/i, '')
    .replace(/[^\w&@'.\- ]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .replace(/[.\-' ]+$/, '')
    .slice(0, 32)
    .replace(/\b\w+/g, (w) => (w.length > 2 ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w))
}

/** Normalized keyword used for learning merchant → category rules */
export function merchantKey(m?: string) {
  return (m || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20)
}

export function looksLikeTransaction(raw: string) {
  const p = parseMessage(raw)
  return p.amount != null && p.type != null
}
