/**
 * Money Note Pro through the App Store and Google Play (RevenueCat checks the receipts — no server of our own needed).
 *
 *   • Monthly and Yearly are sold in the iPhone / Android apps (products "mony_pro_monthly", "mony_pro_yearly",
 *     both unlocking the RevenueCat entitlement "pro").
 *   • The purchase is tied to the Money Note account (RevenueCat app user id = Firebase uid), so the website and the
 *     Windows app see it too: they ask RevenueCat for that account's subscription.
 *   • Pro for life is never sold: it is only given from the admin dashboard (entitlements/{uid}.lifetime).
 *
 * Setup: put the public SDK keys from RevenueCat into .env.production as VITE_RC_IOS_KEY / VITE_RC_ANDROID_KEY.
 * Without them nothing is sold and nobody is locked out.
 */
import { Capacitor } from '@capacitor/core'
import { getSetting, setSetting } from '../db'
import type { Entitlement } from './plan'

const KEYS = {
  ios: (import.meta.env.VITE_RC_IOS_KEY as string | undefined) || '',
  android: (import.meta.env.VITE_RC_ANDROID_KEY as string | undefined) || '',
}
export const ENTITLEMENT_ID = 'pro'
export const PRODUCTS = { monthly: 'mony_pro_monthly', yearly: 'mony_pro_yearly' } as const
export type StorePlanId = keyof typeof PRODUCTS

const platform = () => Capacitor.getPlatform()
/** this phone can buy Pro from its store */
export const canBuyInApp = () => (platform() === 'ios' && !!KEYS.ios) || (platform() === 'android' && !!KEYS.android)
/** iPhone / Android without store subscriptions: hide Pro, donations, external payment links and "Get Pro" ads
 *  (Apple and Google Play only allow digital purchases through their own billing). */
export const hidePaidOnThisDevice = () => (platform() === 'ios' || platform() === 'android') && !canBuyInApp()
/** the store subscriptions are set up at all (so other devices can check an account) */
export const storeConfigured = () => !!(KEYS.ios || KEYS.android)

type RC = typeof import('@revenuecat/purchases-capacitor').Purchases
// the plugin is kept in a plain object: a Capacitor plugin returned from a promise never resolves (it looks "thenable")
let rcP: Promise<{ P: RC }> | null = null
let rcUser: string | null | undefined
async function rcBox(uid: string | null): Promise<{ P: RC }> {
  const { Purchases } = await import('@revenuecat/purchases-capacitor')
  rcP ??= Purchases.configure({ apiKey: platform() === 'ios' ? KEYS.ios : KEYS.android, appUserID: uid ?? undefined }).then(() => {
    rcUser = uid
    return { P: Purchases }
  })
  const { P: p } = await rcP
  // signed in / switched account after the store was set up
  if (uid && uid !== rcUser) {
    await p.logIn({ appUserID: uid })
    rcUser = uid
  }
  return { P: p }
}

export interface StorePlan {
  id: StorePlanId
  price: string
  /** e.g. "$1.00 / month" */
  label: string
  pkg: unknown
}

/** monthly + yearly with the prices the store shows in this country */
export async function storePlans(uid: string | null): Promise<StorePlan[]> {
  if (!canBuyInApp()) return []
  const { P: p } = await rcBox(uid)
  const o = (await p.getOfferings()).current
  if (!o) return []
  const out: StorePlan[] = []
  const pick = (id: StorePlanId) => o.availablePackages.find((x) => x.product.identifier.startsWith(PRODUCTS[id])) ?? (id === 'monthly' ? o.monthly : o.annual)
  for (const id of ['monthly', 'yearly'] as const) {
    const pkg = pick(id)
    if (pkg) out.push({ id, price: pkg.product.priceString, label: `${pkg.product.priceString} / ${id === 'monthly' ? 'month' : 'year'}`, pkg })
  }
  return out
}

/** what the store says about this account, saved on the device for offline use */
async function remember(info: { entitlements: { active: Record<string, { expirationDateMillis: number | null; productIdentifier: string }> } } | undefined) {
  const e = info?.entitlements.active[ENTITLEMENT_ID]
  const ent: Entitlement | null = e ? { proUntil: e.expirationDateMillis ?? Date.now() + 36500 * 86400000, checkedAt: Date.now(), source: 'store', product: e.productIdentifier } : null
  await setSetting('storeEnt', ent)
  return ent
}

/** buy Monthly or Yearly; resolves with the new subscription, or null if cancelled */
export async function buy(plan: StorePlan, uid: string | null): Promise<Entitlement | null> {
  const { P: p } = await rcBox(uid)
  try {
    const r = await p.purchasePackage({ aPackage: plan.pkg as never })
    return await remember(r.customerInfo as never)
  } catch (e) {
    if ((e as { userCancelled?: boolean; code?: string }).userCancelled || (e as { code?: string }).code === '1') return null
    throw e
  }
}

/** "Restore purchases" (Apple requires the button) */
export async function restore(uid: string | null) {
  const { P: p } = await rcBox(uid)
  return remember((await p.restorePurchases()).customerInfo as never)
}

/**
 * The account's store subscription, checked again (phones: through the store SDK; website & Windows: RevenueCat's
 * public endpoint with the app's public key). Keeps the saved answer when offline.
 */
export async function refreshStoreEntitlement(uid: string | null): Promise<Entitlement | null> {
  if (!storeConfigured()) return null
  try {
    if (canBuyInApp()) return await remember((await (await rcBox(uid)).P.getCustomerInfo()).customerInfo as never)
    if (!uid) return null
    const key = KEYS.android || KEYS.ios
    const res = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(uid)}`, { headers: { Authorization: `Bearer ${key}`, 'X-Platform': KEYS.android ? 'android' : 'ios' } })
    if (!res.ok) return getSetting<Entitlement | null>('storeEnt', null)
    const j = (await res.json()) as { subscriber?: { entitlements?: Record<string, { expires_date: string | null; product_identifier: string }> } }
    const e = j.subscriber?.entitlements?.[ENTITLEMENT_ID]
    const until = e ? (e.expires_date ? Date.parse(e.expires_date) : Date.now() + 36500 * 86400000) : 0
    const ent: Entitlement | null = e && until > Date.now() ? { proUntil: until, checkedAt: Date.now(), source: 'store', product: e.product_identifier } : null
    await setSetting('storeEnt', ent)
    return ent
  } catch {
    return getSetting<Entitlement | null>('storeEnt', null)
  }
}
