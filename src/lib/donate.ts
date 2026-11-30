/**
 * Mony Note is free. Donations are optional and go to the owner's donation website
 * (link set in Admin → Donations). The app only ever opens secure https:// links.
 *
 * Polite auto-ask rules (all must be true):
 *  - donations are enabled and a link is set
 *  - the app has been used for at least `minDays` days and `minTx` transactions
 *  - at least `everyDays` days since the last ask, and the user didn't choose "Don't ask again"
 *  - "I already donated" pauses asking for 180 days
 *  - only right after a positive moment (saving a transaction), never on app start
 */
import { db, getSetting, setSetting } from '../db'
import { authConfigured, firebaseApp } from './auth'
import { platform } from './cloud'

export interface DonationConfig {
  enabled: boolean
  url: string
  title: string
  message: string
  button: string
  everyDays: number
  minDays: number
  minTx: number
}

export const DEFAULT_DONATION: DonationConfig = {
  enabled: true,
  url: '',
  title: 'Keep Mony Note free',
  message: 'Mony Note is free, private and has no ads. If it helps you, a small donation keeps it growing for everyone.',
  button: 'Donate',
  everyDays: 30,
  minDays: 7,
  minTx: 20,
}

interface DonateState {
  lastAsk?: number
  snoozeUntil?: number
  never?: boolean
  donatedAt?: number
}

export function safeUrl(u?: string | null): string | null {
  if (!u) return null
  try {
    const x = new URL(u)
    return x.protocol === 'https:' ? x.toString() : null
  } catch {
    return null
  }
}

export function donationConfig(): DonationConfig {
  try {
    return { ...DEFAULT_DONATION, ...JSON.parse(localStorage.getItem('donation-cfg') ?? '{}') }
  } catch {
    return DEFAULT_DONATION
  }
}
export function cacheDonationConfig(c?: Partial<DonationConfig> | null) {
  if (c) localStorage.setItem('donation-cfg', JSON.stringify(c))
}

export async function openDonation(source: 'menu' | 'prompt') {
  const url = safeUrl(donationConfig().url)
  if (!url) return false
  const el = (window as unknown as { electron?: { openExternal: (u: string) => void } }).electron
  if (el) el.openExternal(url)
  else window.open(url, '_blank', 'noopener,noreferrer')
  // anonymous tap counter for the admin dashboard (no user id, no amounts)
  if (authConfigured) {
    try {
      const [app, m] = await Promise.all([firebaseApp(), import('firebase/firestore')])
      await m.addDoc(m.collection(m.getFirestore(app), 'donationClicks'), { at: m.serverTimestamp(), platform: platform(), source })
    } catch {
      /* ignore */
    }
  }
  return true
}

/** Pro for life: any donation (from $1) unlocks it. It works on trust, there is no payment check. */
export interface ProState {
  since: number
  via: 'donation'
}
export async function unlockPro() {
  await setSetting('pro', { since: Date.now(), via: 'donation' } satisfies ProState)
  await donationAnswer('donated')
}
export const PRO_PERKS: { e: string; t: string; s: string }[] = [
  { e: '🎨', t: '3 exclusive color themes', s: 'Royal, Lagoon and Ember' },
  { e: '👑', t: 'Supporter badge', s: 'On your profile, for life' },
  { e: '🤫', t: 'No more donation reminders', s: 'Ever' },
  { e: '❤️', t: 'Keeps Mony Note free', s: 'For you and everyone else' },
]

export async function shouldAskForDonation(): Promise<boolean> {
  // replaced by the Mony Note Pro subscription (More → Mony Note Pro): no more donation pop-ups
  if (Date.now() > 0) return false
  if (await getSetting('pro', null)) return false
  const c = donationConfig()
  if (!c.enabled || !safeUrl(c.url)) return false
  const s = await getSetting<DonateState>('donate', {})
  const now = Date.now()
  if (s.never || (s.snoozeUntil && now < s.snoozeUntil)) return false
  let first = await getSetting<number | null>('firstOpen', null)
  if (!first) {
    first = now
    await setSetting('firstOpen', now)
  }
  if (now - first < c.minDays * 86400000) return false
  if (s.lastAsk && now - s.lastAsk < c.everyDays * 86400000) return false
  if ((await db.transactions.count()) < c.minTx) return false
  return true
}

export async function donationAnswer(a: 'asked' | 'later' | 'donated' | 'never') {
  const s = await getSetting<DonateState>('donate', {})
  const now = Date.now()
  if (a === 'asked' || a === 'later') s.lastAsk = now
  if (a === 'donated') Object.assign(s, { donatedAt: now, snoozeUntil: now + 180 * 86400000, lastAsk: now })
  if (a === 'never') s.never = true
  await setSetting('donate', s)
}
