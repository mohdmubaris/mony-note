import { getSetting, setSetting } from '../db'
import { authConfigured, firebaseApp } from './auth'

/** Live exchange rates (no API key needed). Cached for 12 hours, works offline with the last cache. */
interface FxCache {
  base: string
  rates: Record<string, number>
  at: number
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
