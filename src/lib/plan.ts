/**
 * Free plan, ads and Money Note Pro.
 *
 *   1. No ads: until `adFreeEntries` entries (300) or `adFreeDays` days (60), whichever comes first.
 *   2. Free with ads after that.
 *   3. At `limitEntries` entries (1,000) new entries need Pro. Nothing is ever hidden or locked:
 *      people can still open, view, edit and export everything they have.
 * Pro (monthly / yearly in the stores, or for life from the admin) removes ads and the limit.
 *
 * Who has Pro is decided on the server: /entitlements/{uid} can only be written by the payment
 * webhook or by an admin, never by the apps. The apps keep the last answer for offline use.
 *
 * The entry limit is only enforced while Pro is switched on in the admin panel AND Pro can be bought
 * (store subscriptions or a payment link), so nobody hits a wall without a way to get Pro.
 */
import { db, getSetting, setSetting } from '../db'
import type { Transaction } from '../types'
import { authConfigured, fb, firebaseApp } from './auth'
import { safeUrl } from './donate'
import { canBuyInApp, storeConfigured } from './iap'
import { Capacitor } from '@capacitor/core'

export const DAY = 86400000

export interface PlanConfig {
  /** master switch (Admin → Pro plan) */
  enabled: boolean
  /** https link to the payment page (e.g. a Stripe Payment Link) */
  checkoutUrl: string
  /** https link where subscribers manage or cancel (optional) */
  manageUrl: string
  /** shown in the app, e.g. "$1" (the stores show their own local price) */
  price: string
  /** shown in the app for the yearly plan, e.g. "$10" */
  yearlyPrice: string
  /** no ads for this many days after the first use… */
  adFreeDays: number
  /** …or this many entries, whichever comes first */
  adFreeEntries: number
  /** new entries need Pro after this many */
  limitEntries: number
}
export const DEFAULT_PLAN: PlanConfig = { enabled: true, checkoutUrl: '', manageUrl: '', price: '$1', yearlyPrice: '$10', adFreeDays: 60, adFreeEntries: 300, limitEntries: 1000 }

/** the server's answer for this account, remembered on the device */
export interface Entitlement {
  /** Pro is paid until this moment (ms) */
  proUntil?: number
  lifetime?: boolean
  /** first use of this account, from the server (cannot be reset by reinstalling) */
  trialStart?: number
  checkedAt?: number
  uid?: string
  /** "store" = App Store / Google Play subscription */
  source?: 'store' | 'admin'
  product?: string
}

/** People who unlocked "Pro for life" with a donation before subscriptions existed keep it. */
export const LEGACY_PRO_BEFORE = Date.UTC(2026, 11, 15)
export interface LegacyPro {
  since: number
  via?: string
}

export interface PlanInput {
  now: number
  cfg: PlanConfig
  /** first use on this device (ms) */
  trialStart: number
  /** createdAt of every entry (ms; missing = old entry) */
  entryTimes: (number | undefined)[]
  ent?: Entitlement | null
  /** App Store / Google Play subscription (monthly or yearly) */
  store?: Entitlement | null
  legacy?: LegacyPro | null
  /** the stores are set up (overridable in tests) */
  storeReady?: boolean
}
export interface PlanState {
  /** trial = free, no ads · ads = free with ads · locked = free with ads, new entries need Pro · pro */
  status: 'pro' | 'trial' | 'ads' | 'locked'
  /** why the ads started */
  reason?: 'time' | 'entries'
  /** show ads */
  ads: boolean
  lifetime: boolean
  proUntil?: number
  trialStart: number
  /** when the ad-free time ends */
  trialEnds: number
  /** ad-free days left */
  daysLeft: number
  entries: number
  /** ad-free entries left */
  entriesLeft: number
  /** entries left before Pro is needed */
  limitLeft: number
  /** false while Pro cannot be bought yet (switched off, or no way to pay) */
  enforced: boolean
}

/** a few days of patience when a renewal is late or the phone was offline */
export const GRACE = 3 * DAY

export function cleanPlan(c?: Partial<PlanConfig> | null): PlanConfig {
  const x = { ...DEFAULT_PLAN, ...(c ?? {}) }
  const int = (v: unknown, def: number, min: number, max: number) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Math.round(Number(v)))) : def)
  return {
    enabled: x.enabled !== false,
    checkoutUrl: safeUrl(x.checkoutUrl) ?? '',
    manageUrl: safeUrl(x.manageUrl) ?? '',
    price: String(x.price || DEFAULT_PLAN.price).slice(0, 12),
    yearlyPrice: String(x.yearlyPrice || DEFAULT_PLAN.yearlyPrice).slice(0, 12),
    adFreeDays: int(x.adFreeDays, DEFAULT_PLAN.adFreeDays, 0, 3650),
    adFreeEntries: int(x.adFreeEntries, DEFAULT_PLAN.adFreeEntries, 0, 1_000_000),
    limitEntries: int(x.limitEntries, DEFAULT_PLAN.limitEntries, 1, 10_000_000),
  }
}

function storeReadyHere(cfg: PlanConfig) {
  const p = Capacitor.getPlatform()
  if (p === 'ios' || p === 'android') return canBuyInApp()
  return !!cfg.checkoutUrl || storeConfigured()
}

export function planState(i: PlanInput): PlanState {
  const cfg = i.cfg
  // the earliest known start wins: reinstalling or a second device never restarts the trial
  const start = Math.min(i.trialStart, i.ent?.trialStart && i.ent.trialStart > 0 ? i.ent.trialStart : Infinity)
  const trialEnds = start + cfg.adFreeDays * DAY
  // entries recorded before the trial started (people who used the app before Pro existed) do not count
  const entries = i.entryTimes.filter((t) => t == null || t >= start - DAY).length
  const daysLeft = Math.max(0, Math.ceil((trialEnds - i.now) / DAY))
  const entriesLeft = Math.max(0, cfg.adFreeEntries - entries)
  const limitLeft = Math.max(0, cfg.limitEntries - entries)
  // nobody hits the entry limit while there is no way to pay (no store subscriptions and no payment link)
  // a phone can only enforce the limit when it can sell Pro itself (iPhone: no outside payment links)
  const enforced = cfg.enabled && (i.storeReady ?? storeReadyHere(cfg))
  const base = { trialStart: start, trialEnds, daysLeft, entries, entriesLeft, limitLeft, enforced }

  const legacy = !!i.legacy && i.legacy.since > 0 && i.legacy.since < LEGACY_PRO_BEFORE
  if (i.ent?.lifetime || legacy) return { ...base, status: 'pro', ads: false, lifetime: true }
  // paid: given from the admin dashboard, or bought in the App Store / Google Play (whichever lasts longer)
  const until = Math.max(i.ent?.proUntil ?? 0, i.store?.proUntil ?? 0)
  if (until && until + GRACE > i.now) return { ...base, status: 'pro', ads: false, lifetime: false, proUntil: until }

  const reason = entries >= cfg.adFreeEntries ? 'entries' : i.now >= trialEnds ? 'time' : undefined
  if (!reason || !cfg.enabled) return { ...base, status: 'trial', reason, ads: false, lifetime: false }
  if (enforced && entries >= cfg.limitEntries) return { ...base, status: 'locked', reason, ads: true, lifetime: false }
  return { ...base, status: 'ads', reason, ads: true, lifetime: false }
}

/** May this device add a NEW entry? (editing, viewing and exporting are always allowed) */
export const canAddEntries = (p: PlanState) => p.status !== 'locked'

/** "62 days or 280 entries without ads" */
export function trialText(p: PlanState) {
  const d = `${p.daysLeft} day${p.daysLeft === 1 ? '' : 's'}`
  const e = `${p.entriesLeft} entr${p.entriesLeft === 1 ? 'y' : 'ies'}`
  return `${d} or ${e} without ads`
}

// ───────────────────────── config (from the admin panel, remembered for offline use) ─────────────────────────
export function planConfig(): PlanConfig {
  try {
    return cleanPlan(JSON.parse(localStorage.getItem('plan-cfg') ?? '{}'))
  } catch {
    return DEFAULT_PLAN
  }
}
export function cachePlanConfig(c?: Partial<PlanConfig> | null) {
  if (c) localStorage.setItem('plan-cfg', JSON.stringify(c))
  window.dispatchEvent(new Event('mony-plan'))
}

// ───────────────────────── this device ─────────────────────────
/** The trial starts the first time this version runs (so people who already used the app get the full trial too). */
export async function ensureTrialStart(): Promise<number> {
  let t = await getSetting<number | null>('trialStart', null)
  if (!t || t > Date.now()) {
    t = Date.now()
    await setSetting('trialStart', t)
  }
  return t
}

/** Plan state straight from the database (used by the small desktop windows and before saving quick entries). */
export async function currentPlan(now = Date.now()): Promise<PlanState> {
  const [trialStart, ent, legacy, store, times] = await Promise.all([
    ensureTrialStart(),
    getSetting<Entitlement | null>('entitlement', null),
    getSetting<LegacyPro | null>('pro', null),
    getSetting<Entitlement | null>('storeEnt', null),
    db.transactions.toArray().then((l) => l.map((t) => t.createdAt as number | undefined)),
  ])
  return planState({ now, cfg: planConfig(), trialStart, entryTimes: times, ent, legacy, store })
}

/** Plan state from data that is already loaded (the main window re-renders live). */
export function planFromData(settings: Record<string, unknown>, txs: Pick<Transaction, 'createdAt'>[], cfg: PlanConfig, now = Date.now()): PlanState {
  return planState({
    now,
    cfg,
    trialStart: (settings.trialStart as number) || now,
    entryTimes: txs.map((t) => t.createdAt as number | undefined),
    ent: settings.entitlement as Entitlement | null,
    store: settings.storeEnt as Entitlement | null,
    legacy: settings.pro as LegacyPro | null,
  })
}

// ───────────────────────── the server's answer ─────────────────────────
const ms = (v: unknown): number | undefined => {
  if (v == null) return undefined
  if (typeof v === 'number') return v
  const t = v as { toMillis?: () => number }
  return typeof t.toMillis === 'function' ? t.toMillis() : undefined
}

/**
 * Asks the server whether this account has Pro and when its trial started, and remembers the answer.
 * Returns null for guests or when offline (the remembered answer stays).
 */
export async function refreshEntitlement(): Promise<Entitlement | null> {
  if (!authConfigured) return null
  try {
    const { auth } = await fb()
    await auth.authStateReady()
    const uid = auth.currentUser?.uid
    if (!uid) {
      // signed out: Pro belongs to the account, not to the device
      if (await getSetting('entitlement', null)) await setSetting('entitlement', null)
      return null
    }
    const [app, m] = await Promise.all([firebaseApp(), import('firebase/firestore')])
    const store = m.getFirestore(app)
    const [e, u] = await Promise.all([m.getDoc(m.doc(store, 'entitlements', uid)), m.getDoc(m.doc(store, 'users', uid))])
    const local = await ensureTrialStart()
    let trialStart = ms(u.data()?.trialStart)
    if (!trialStart) {
      // first time for this account: the server keeps the start (it can be written once and never changed)
      trialStart = local
      await m.setDoc(m.doc(store, 'users', uid), { trialStart: m.Timestamp.fromMillis(Math.min(local, Date.now())) }, { merge: true }).catch(() => {})
    }
    const ent: Entitlement = { uid, proUntil: ms(e.data()?.proUntil), lifetime: e.data()?.lifetime === true, trialStart, checkedAt: Date.now() }
    await setSetting('entitlement', ent)
    return ent
  } catch {
    return null
  }
}

/** The payment page for the signed-in account. The account id travels with it so the payment unlocks the right account. */
export async function checkoutLink(): Promise<string | null> {
  const url = safeUrl(planConfig().checkoutUrl)
  if (!url || !authConfigured) return null
  const { auth } = await fb()
  await auth.authStateReady()
  const uid = auth.currentUser?.uid
  if (!uid) return null
  const u = new URL(url)
  u.searchParams.set('client_reference_id', uid)
  return u.toString()
}

export function openExternal(url: string) {
  const el = (window as unknown as { electron?: { openExternal: (u: string) => void } }).electron
  if (el) el.openExternal(url)
  else window.open(url, '_blank', 'noopener,noreferrer')
}
