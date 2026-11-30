/**
 * What the app shares with the admin dashboard (only when signed in to an online account):
 *  - profile basics + platform/app version + last active time
 *  - COUNTS of items (transactions, accounts, budgets…) – never amounts, notes or merchants
 *  - crash reports, feedback/support messages
 * And what it reads: remote config (announcement, maintenance mode, minimum version).
 */
import { db } from '../db'
import { authConfigured, fb, firebaseApp } from './auth'

export const APP_VERSION = '1.0.0'

export function platform(): string {
  const cap = (window as unknown as { Capacitor?: { getPlatform?: () => string } }).Capacitor
  if (cap?.getPlatform && cap.getPlatform() !== 'web') return cap.getPlatform()
  if ((window as unknown as { electron?: unknown }).electron) return 'desktop'
  const ua = navigator.userAgent
  if (/android/i.test(ua)) return 'android-web'
  if (/iphone|ipad/i.test(ua)) return 'ios-web'
  return 'web'
}

async function fs() {
  const [app, m] = await Promise.all([firebaseApp(), import('firebase/firestore')])
  return { store: m.getFirestore(app), m }
}

async function currentUid() {
  const { auth } = await fb()
  await auth.authStateReady()
  return auth.currentUser?.uid ?? null
}

/** Called on app start & every few hours while open */
export async function heartbeat(profile: { name?: string; email?: string; country?: string }, pro = false) {
  if (!authConfigured) return
  try {
    const uid = await currentUid()
    if (!uid) return
    const { store, m } = await fs()
    const [transactions, accounts, budgets, goals, categories, captured, planned] = await Promise.all([
      db.transactions.count(),
      db.accounts.count(),
      db.budgets.count(),
      db.goals.count(),
      db.categories.count(),
      db.transactions.where('source').anyOf('sms', 'email', 'share').count().catch(() => 0),
      db.planned.count(),
    ])
    const ref = m.doc(store, 'users', uid)
    const snap = await m.getDoc(ref)
    await m.setDoc(
      ref,
      {
        name: profile.name ?? null,
        email: profile.email ?? null,
        country: profile.country ?? null,
        platform: platform(),
        version: APP_VERSION,
        lastActiveAt: m.serverTimestamp(),
        ...(snap.exists() ? {} : { createdAt: m.serverTimestamp() }),
        stats: { transactions, accounts, budgets, goals, categories, captured, planned },
        pro,
      },
      { merge: true },
    )
  } catch {
    /* offline or not configured – ignore */
  }
}

export async function reportError(message: string, stack?: string, screen?: string) {
  if (!authConfigured) return
  try {
    const uid = await currentUid().catch(() => null)
    if (!uid) return // reports are accepted from signed-in users only (anti-spam)
    const { store, m } = await fs()
    // one report per minute per user (the security rules check this id)
    await m.setDoc(m.doc(store, 'errors', `${uid}_${Math.floor(Date.now() / 60000)}`), {
      message: message.slice(0, 1900),
      stack: (stack ?? '').slice(0, 5900),
      uid,
      platform: platform(),
      version: APP_VERSION,
      screen: screen ?? location.pathname,
      at: m.serverTimestamp(),
    })
  } catch {
    /* ignore */
  }
}

export async function sendFeedback(kind: 'bug' | 'idea' | 'question' | 'other', message: string, rating?: number) {
  const { store, m } = await fs()
  const uid = await currentUid()
  if (!uid) throw new Error('Sign in to an account to contact support.')
  // one message per minute per user (the security rules check this id)
  await m.setDoc(m.doc(store, 'feedback', `${uid}_${Math.floor(Date.now() / 60000)}`), {
    uid,
    kind,
    message: message.slice(0, 3900),
    rating: rating ? Math.min(5, Math.max(1, Math.round(rating))) : null,
    platform: platform(),
    version: APP_VERSION,
    status: 'open',
    at: m.serverTimestamp(),
  }).catch((e: { code?: string }) => {
    throw new Error(e?.code === 'permission-denied' ? 'Please wait a minute before sending another message.' : 'Could not send. Check your connection and try again.')
  })
}

export interface PublicConfig {
  auth?: Partial<Record<'email' | 'google' | 'apple' | 'facebook', boolean>>
  vapidKey?: string
  revenuecatIos?: string
  revenuecatAndroid?: string
}
let pubP: Promise<PublicConfig> | null = null
/** Public, non-secret settings from the admin dashboard (enabled sign-in methods, public keys) */
export function publicConfig(): Promise<PublicConfig> {
  if (!authConfigured) return Promise.resolve({})
  pubP ??= (async () => {
    try {
      const { store, m } = await fs()
      const c = ((await m.getDoc(m.doc(store, 'config', 'public'))).data() as PublicConfig) ?? {}
      localStorage.setItem('public-config', JSON.stringify(c))
      return c
    } catch {
      return JSON.parse(localStorage.getItem('public-config') ?? '{}')
    }
  })()
  return pubP
}

export interface RemoteConfig {
  announcement?: { text: string; tone: 'info' | 'warning' | 'success'; id: string } | null
  maintenance?: { on: boolean; message?: string } | null
  minVersion?: string | null
  donation?: Partial<import('./donate').DonationConfig> | null
  /** free trial + Pro subscription settings (Admin → Pro plan) */
  plan?: Partial<import('./plan').PlanConfig> | null
  /** App Store / Google Play links for the "Get the app" banner on the website */
  stores?: { ios?: string; android?: string } | null
  /** Ideas & partner offers on the Investments screen */
  invest?: InvestTip[] | null
}
export interface InvestTip {
  title: string
  text?: string
  emoji?: string
  url?: string
  sponsored?: boolean
}

export async function registerPushToken(token: string) {
  const uid = await currentUid()
  if (!uid) return
  const { store, m } = await fs()
  await m.setDoc(m.doc(store, 'pushTokens', token), { uid, platform: platform(), version: APP_VERSION, updatedAt: m.serverTimestamp() })
}

export async function logPrivacyRequest(type: 'export' | 'delete') {
  try {
    const uid = await currentUid()
    if (!uid) return
    const { store, m } = await fs()
    await m.addDoc(m.collection(store, 'privacyRequests'), { uid, type, status: 'done', at: m.serverTimestamp() })
  } catch {
    /* ignore */
  }
}

export async function callFn<T>(name: string, data?: unknown): Promise<T> {
  const [app, f] = await Promise.all([firebaseApp(), import('firebase/functions')])
  return (await f.httpsCallable(f.getFunctions(app, 'asia-south1'), name)(data)).data as T
}

/** Loads bank SMS formats from the admin panel (cached on the device for offline use) */
export async function syncParserRules() {
  const { setRemoteRules } = await import('./parser')
  const cached = localStorage.getItem('parser-rules')
  if (cached) setRemoteRules(JSON.parse(cached))
  if (!authConfigured) return
  try {
    const { store, m } = await fs()
    const s = await m.getDocs(m.collection(store, 'parserRules'))
    const rules = s.docs.map((d) => ({ id: d.id, ...d.data() })) as import('./parser').ParserRule[]
    localStorage.setItem('parser-rules', JSON.stringify(rules))
    setRemoteRules(rules)
  } catch {
    /* offline – keep cache */
  }
}

export async function fetchRemoteConfig(): Promise<RemoteConfig | null> {
  if (!authConfigured) return null
  try {
    const { store, m } = await fs()
    const s = await m.getDoc(m.doc(store, 'config', 'app'))
    const rc = (s.data() as RemoteConfig) ?? null
    const { cacheDonationConfig } = await import('./donate')
    cacheDonationConfig(rc?.donation) // remembered for offline use
    ;(await import('./plan')).cachePlanConfig(rc?.plan ?? null)
    localStorage.setItem('remote-config', JSON.stringify({ stores: rc?.stores ?? null, invest: rc?.invest ?? null }))
    return rc
  } catch {
    const c = localStorage.getItem('remote-config')
    return c ? (JSON.parse(c) as RemoteConfig) : null
  }
}

export function versionLess(a: string, b: string) {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) < (pb[i] ?? 0)
  return false
}
