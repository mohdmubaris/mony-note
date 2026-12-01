import { getSetting, setSetting } from '../db'
import { authConfigured, firebaseApp } from './auth'

/** Live exchange rates (no API key needed). Cached for 12 hours, works offline with the last cache. */
interface FxCache {
  base: string
  rates: Record<string, number>
  at: number
}

/** every currency in use (ISO 4217) — a fixed list for phones whose browser can't list them */
const ISO_4217 =
  'AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CLP CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XOF XPF YER ZAR ZMW ZWL'.split(' ')

/** popular first, then every other currency A–Z */
export function allCurrencies(): string[] {
  let all = ISO_4217
  try {
    const sv = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf
    // drop old / fund / metal codes the browser still knows (e.g. XAU, USN)
    if (sv) all = [...new Set([...ISO_4217, ...sv('currency').filter((c) => /^[A-Z]{3}$/.test(c) && !/^X[A-Z]{2}$/.test(c) && !['USN', 'USS', 'CHE', 'CHW', 'BOV', 'CLF', 'COU', 'MXV', 'UYI', 'UYW', 'VED'].includes(c))])].sort()
  } catch {
    /* fixed list */
  }
  return [...POPULAR_CURRENCIES, ...all.filter((c) => !POPULAR_CURRENCIES.includes(c))]
}
/** "INR — Indian Rupee" */
export function currencyLabel(code: string) {
  try {
    const n = new Intl.DisplayNames(undefined, { type: 'currency' }).of(code)
    return n && n !== code ? `${code} — ${n}` : code
  } catch {
    return code
  }
}

export const POPULAR_CURRENCIES = [
  'AED', 'USD', 'EUR', 'GBP', 'INR', 'SAR', 'QAR', 'OMR', 'KWD', 'BHD', 'PKR', 'EGP', 'JOD',
  'PHP', 'LKR', 'BDT', 'NPR', 'CAD', 'AUD', 'NZD', 'SGD', 'MYR', 'JPY', 'CNY', 'TRY', 'CHF', 'ZAR',
]

let mem: FxCache | null = null

/** Privacy: with Firebase connected, rates come from our own server (config/fx), so no third party sees users. */
async function serverRates(base: string): Promise<FxCache | null> {
  if (!authConfigured) return null
  try {
    const [app, m] = await Promise.all([firebaseApp(), import('firebase/firestore')])
    const s = await m.getDoc(m.doc(m.getFirestore(app), 'config', 'fx'))
    const usd = s.get('rates') as Record<string, number> | undefined
    if (!usd?.[base]) return null
    // re-base USD rates to the user's currency
    const rates: Record<string, number> = {}
    for (const [c, v] of Object.entries(usd)) rates[c] = v / usd[base]
    return { base, rates, at: s.get('at')?.toMillis?.() ?? Date.now() }
  } catch {
    return null
  }
}

export async function getRates(base: string, force = false): Promise<FxCache | null> {
  if (!mem) mem = await getSetting<FxCache | null>('fx', null)
  const fresh = mem && mem.base === base && Date.now() - mem.at < 12 * 3600 * 1000
  if (fresh && !force) return mem
  const srv = await serverRates(base)
  if (srv) {
    mem = srv
    await setSetting('fx', mem)
    return mem
  }
  if (authConfigured) return mem && mem.base === base ? mem : null // never fall back to a third party once the server is set up
  try {
    const r = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(base)}`)
    const j = await r.json()
    if (j?.result === 'success' && j.rates) {
      mem = { base, rates: j.rates, at: Date.now() }
      await setSetting('fx', mem)
    }
  } catch {
    /* offline – fall back to cache */
  }
  return mem && mem.base === base ? mem : null
}

/** Load the saved rates so screens can convert instantly (call once at start-up). */
export function primeRates(base: string) {
  return getRates(base).catch(() => null)
}

/** Instant conversion with the last saved rates (totals across currencies). Unknown rate → the same number. */
export function toBaseSync(amount: number, from: string | undefined, base: string) {
  if (!from || from === base || !mem || mem.base !== base) return amount
  const r = mem.rates[from]
  return r ? Math.round((amount / r) * 100) / 100 : amount
}
/** base → another currency (instant, last saved rates) */
export function fromBaseSync(amount: number, to: string | undefined, base: string) {
  if (!to || to === base || !mem || mem.base !== base) return amount
  const r = mem.rates[to]
  return r ? Math.round(amount * r * 100) / 100 : amount
}
/** between any two currencies (instant) */
export function convertSync(amount: number, from: string, to: string, base: string) {
  return from === to ? amount : fromBaseSync(toBaseSync(amount, from, base), to, base)
}

/** Convert `amount` in `from` currency into the base currency. Returns rate = base per 1 unit of `from`. */
export async function toBase(amount: number, from: string, base: string) {
  if (!from || from === base) return { amount, rate: 1 }
  const fx = await getRates(base)
  const r = fx?.rates[from]
  if (!r) return null
  const rate = 1 / r
  return { amount: Math.round(amount * rate * 100) / 100, rate }
}
