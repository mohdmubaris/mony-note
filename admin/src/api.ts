/**
 * Admin data access. Two sources:
 *  - live: Firebase (Auth custom claims + Firestore + Cloud Functions), protected by firestore.rules
 *  - demo: generated sample data so the dashboard can be previewed before Firebase is connected
 */
import { authConfigured, fb, firebaseApp } from '../../src/lib/auth'

export type Role = 'owner' | 'staff'
export const PERMS = [
  { id: 'analytics', label: 'Dashboard & analytics' },
  { id: 'users.view', label: 'View users' },
  { id: 'users.manage', label: 'Disable / enable users' },
  { id: 'support', label: 'Support tickets' },
  { id: 'errors', label: 'Error reports' },
  { id: 'content', label: 'Announcements & app config' },
] as const
export type Perm = (typeof PERMS)[number]['id']

export interface Admin {
  uid: string
  email: string
  name: string
  role: Role
  perms: Perm[]
  /** this session was signed in with 2-step verification */
  mfa: boolean
}

export type ProviderId = 'email' | 'google' | 'facebook' | 'apple'
export interface Integrations {
  providers: {
    email: { enabled: boolean }
    google: { enabled: boolean; clientId: string; secretSet: boolean; last4: string | null }
    facebook: { enabled: boolean; clientId: string; secretSet: boolean; last4: string | null }
    apple: { enabled: boolean; clientId: string; teamId: string; keyId: string; bundleId: string; secretSet: boolean; last4: string | null }
  }
  authorizedDomains: string[]
  totpMfa: boolean
  secrets: Record<'fxApiKey', { set: boolean; last4: string | null; updatedAt: number | null }>
  publicConfig: { vapidKey?: string; auth?: Partial<Record<ProviderId, boolean>> }
}
export interface ProviderInput {
  enabled: boolean
  clientId?: string
  clientSecret?: string
  apple?: { teamId?: string; keyId?: string; bundleId?: string }
}
export interface UserRow {
  uid: string
  name: string | null
  email: string | null
  country: string | null
  platform: string
  version: string
  createdAt: number
  lastActiveAt: number
  disabled?: boolean
  stats: { transactions: number; accounts: number; budgets: number; goals: number; categories: number; captured: number; planned: number }
}
export interface Ticket {
  id: string
  uid: string
  kind: string
  message: string
  rating: number | null
  platform: string
  version: string
  status: 'open' | 'progress' | 'resolved'
  note?: string
  at: number
}
export interface ErrorRow {
  id: string
  message: string
  stack: string
  uid: string | null
  platform: string
  version: string
  screen: string
  at: number
}
export interface StaffRow {
  uid: string
  email: string
  name: string
  perms: Perm[]
  addedAt: number
}
export interface AuditRow {
  id: string
  actor: string
  action: string
  detail: Record<string, unknown>
  at: number
}
export type { DonationConfig } from '../../src/lib/donate'
import type { DonationConfig } from '../../src/lib/donate'
export interface EntitlementRow {
  proUntil?: number
  lifetime?: boolean
}
export interface AppConfig {
  announcement?: { text: string; tone: 'info' | 'warning' | 'success'; id: string } | null
  maintenance?: { on: boolean; message?: string } | null
  minVersion?: string | null
  donation?: Partial<DonationConfig> | null
  /** free trial + Pro subscription (read by the apps) */
  plan?: Partial<import('../../src/lib/plan').PlanConfig> | null
  stores?: { ios?: string; android?: string } | null
  invest?: InvestTip[] | null
}
export type { InvestTip } from '../../src/lib/cloud'
import type { InvestTip } from '../../src/lib/cloud'
/** In-app notification (shown in every app's notification center) */
export interface AdminNotice {
  id: string
  title: string
  body: string
  icon: string
  url?: string
  active: boolean
  at: number
}
export interface DonationClick {
  at: number
  platform: string
  source: 'prompt' | 'menu'
}
export type { ParserRule } from '../../src/lib/parser'
import type { ParserRule } from '../../src/lib/parser'

export interface Campaign {
  id: string
  title: string
  body: string
  segment: { platform?: string; inactiveDays?: number; plan?: string }
  targeted: number
  sent: number
  failed: number
  at: number
}
export interface PrivacyRequest {
  id: string
  uid: string
  type: 'export' | 'delete'
  status: string
  at: number
}
export interface ReportsConfig {
  weekly: boolean
  to: string
}

/** Thrown by signIn when the account has 2-step verification: call resolve(code) with the 6-digit code */
export class MfaRequired extends Error {
  resolve: (code: string) => Promise<Admin>
  constructor(resolve: (code: string) => Promise<Admin>) {
    super('Enter the 6-digit code from your authenticator app.')
    this.resolve = resolve
  }
}

export interface Source {
  demo: boolean
  me(): Promise<Admin | null>
  signIn(email: string, pw: string): Promise<Admin>
  parserRules(): Promise<ParserRule[]>
  saveParserRule(r: ParserRule): Promise<void>
  deleteParserRule(id: string): Promise<void>
  campaigns(): Promise<Campaign[]>
  sendPush(title: string, body: string, segment: Campaign['segment']): Promise<{ targeted: number; sent: number; failed: number }>
  donationClicks(): Promise<DonationClick[]>
  notices(): Promise<AdminNotice[]>
  postNotice(n: Omit<AdminNotice, 'id' | 'at' | 'active'>): Promise<void>
  setNoticeActive(id: string, active: boolean): Promise<void>
  deleteNotice(id: string): Promise<void>
  privacyRequests(): Promise<PrivacyRequest[]>
  reports(): Promise<ReportsConfig>
  saveReports(r: ReportsConfig): Promise<void>
  sendReportNow(): Promise<void>
  mfaEnrolled(): Promise<boolean>
  startMfa(): Promise<{ qr: string; secret: string; finish: (code: string) => Promise<void> }>
  integrations(): Promise<Integrations>
  setAuthProvider(p: ProviderId, input: ProviderInput): Promise<void>
  setDomains(domains: string[]): Promise<void>
  setTotp(on: boolean): Promise<void>
  setSecret(name: 'fxApiKey', value: string): Promise<void>
  savePublic(patch: Integrations['publicConfig']): Promise<void>
  signInGoogle(): Promise<Admin>
  signOut(): Promise<void>
  users(): Promise<UserRow[]>
  tickets(): Promise<Ticket[]>
  setTicket(id: string, patch: Partial<Pick<Ticket, 'status' | 'note'>>): Promise<void>
  errors(): Promise<ErrorRow[]>
  deleteErrors(ids: string[]): Promise<void>
  config(): Promise<AppConfig>
  saveConfig(c: AppConfig): Promise<void>
  staff(): Promise<StaffRow[]>
  addStaff(email: string, name: string, perms: Perm[]): Promise<{ setupLink: string | null }>
  updateStaff(uid: string, perms: Perm[]): Promise<void>
  removeStaff(uid: string): Promise<void>
  setUserDisabled(uid: string, disabled: boolean): Promise<void>
  /** who has Pro: uid → paid until / lifetime */
  entitlements(): Promise<Record<string, EntitlementRow>>
  setEntitlement(uid: string, e: EntitlementRow | null): Promise<void>
  audit(): Promise<AuditRow[]>
  ping(): Promise<number>
}

const demoEnts: Record<string, EntitlementRow> = {}

// ───────────────────────── Live (Firebase) ─────────────────────────
const ts = (v: unknown) => (v && typeof v === 'object' && 'toMillis' in v ? (v as { toMillis: () => number }).toMillis() : typeof v === 'number' ? v : 0)

async function store() {
  const [app, m] = await Promise.all([firebaseApp(), import('firebase/firestore')])
  return { db: m.getFirestore(app), m }
}
async function call<T>(name: string, data: unknown): Promise<T> {
  const [app, f] = await Promise.all([firebaseApp(), import('firebase/functions')])
  const fn = f.httpsCallable(f.getFunctions(app, 'asia-south1'), name)
  return (await fn(data)).data as T
}

async function adminFromUser(): Promise<Admin | null> {
  const { auth } = await fb()
  await auth.authStateReady()
  const u = auth.currentUser
  if (!u) return null
  const t = await u.getIdTokenResult(true)
  const role = t.claims.role as Role | undefined
  if (role !== 'owner' && role !== 'staff') return null
  return { uid: u.uid, email: u.email ?? '', name: u.displayName ?? '', role, perms: (t.claims.perms as Perm[]) ?? [], mfa: !!t.signInSecondFactor }
}

async function qrDataUrl(text: string) {
  const QR = await import('qrcode')
  return QR.toDataURL(text, { margin: 1, width: 220 })
}

export const live: Source = {
  demo: false,
  me: adminFromUser,
  async signIn(email, pw) {
    const { auth, m } = await fb()
    await m.setPersistence(auth, m.browserSessionPersistence) // admin sessions end when the browser closes
    try {
      await m.signInWithEmailAndPassword(auth, email.trim(), pw)
    } catch (e) {
      if ((e as { code?: string }).code === 'auth/multi-factor-auth-required') {
        const resolver = m.getMultiFactorResolver(auth, e as import('firebase/auth').MultiFactorError)
        const hint = resolver.hints.find((h) => h.factorId === m.TotpMultiFactorGenerator.FACTOR_ID) ?? resolver.hints[0]
        throw new MfaRequired(async (code) => {
          await resolver.resolveSignIn(m.TotpMultiFactorGenerator.assertionForSignIn(hint.uid, code))
          const a = await adminFromUser()
          if (!a) {
            await m.signOut(auth)
            throw new Error('This account does not have admin access.')
          }
          return a
        })
      }
      throw new Error((e as { code?: string }).code === 'auth/invalid-credential' ? 'Email or password is incorrect.' : (e as Error).message)
    }
    const a = await adminFromUser()
    if (!a) {
      await m.signOut(auth)
      throw new Error('This account does not have admin access.')
    }
    return a
  },
  async signInGoogle() {
    const { auth, m } = await fb()
    await m.setPersistence(auth, m.browserSessionPersistence)
    await m.signInWithPopup(auth, new m.GoogleAuthProvider())
    const a = await adminFromUser()
    if (!a) {
      await m.signOut(auth)
      throw new Error('This account does not have admin access.')
    }
    return a
  },
  async signOut() {
    const { auth, m } = await fb()
    await m.signOut(auth)
  },
  async users() {
    const { db, m } = await store()
    const s = await m.getDocs(m.query(m.collection(db, 'users'), m.orderBy('lastActiveAt', 'desc'), m.limit(1000)))
    return s.docs.map((d) => {
      const x = d.data()
      return { uid: d.id, ...x, createdAt: ts(x.createdAt), lastActiveAt: ts(x.lastActiveAt), stats: x.stats ?? {} } as UserRow
    })
  },
  async tickets() {
    const { db, m } = await store()
    const s = await m.getDocs(m.query(m.collection(db, 'feedback'), m.orderBy('at', 'desc'), m.limit(300)))
    return s.docs.map((d) => ({ id: d.id, ...d.data(), at: ts(d.data().at) }) as Ticket)
  },
  async setTicket(id, patch) {
    const { db, m } = await store()
    await m.updateDoc(m.doc(db, 'feedback', id), patch)
  },
  async errors() {
    const { db, m } = await store()
    const s = await m.getDocs(m.query(m.collection(db, 'errors'), m.orderBy('at', 'desc'), m.limit(500)))
    return s.docs.map((d) => ({ id: d.id, ...d.data(), at: ts(d.data().at) }) as ErrorRow)
  },
  async deleteErrors(ids) {
    const { db, m } = await store()
    const b = m.writeBatch(db)
    ids.forEach((id) => b.delete(m.doc(db, 'errors', id)))
    await b.commit()
  },
  async config() {
    const { db, m } = await store()
    return ((await m.getDoc(m.doc(db, 'config', 'app'))).data() as AppConfig) ?? {}
  },
  async saveConfig(c) {
    const { db, m } = await store()
    await m.setDoc(m.doc(db, 'config', 'app'), c, { merge: true })
  },
  async staff() {
    const { db, m } = await store()
    const s = await m.getDocs(m.collection(db, 'staff'))
    return s.docs.map((d) => ({ uid: d.id, ...d.data(), addedAt: ts(d.data().addedAt) }) as StaffRow)
  },
  addStaff: (email, name, perms) => call('addStaff', { email, name, perms }),
  updateStaff: (uid, perms) => call('updateStaff', { uid, perms }),
  removeStaff: (uid) => call('removeStaff', { uid }),
  setUserDisabled: (uid, disabled) => call('setUserDisabled', { uid, disabled }),
  async entitlements() {
    const { db, m } = await store()
    const s = await m.getDocs(m.collection(db, 'entitlements'))
    const out: Record<string, EntitlementRow> = {}
    s.docs.forEach((d) => {
      const x = d.data()
      out[d.id] = { proUntil: ts(x.proUntil) || undefined, lifetime: x.lifetime === true }
    })
    return out
  },
  async setEntitlement(uid, e) {
    const { db, m } = await store()
    const ref = m.doc(db, 'entitlements', uid)
    if (!e) return void (await m.deleteDoc(ref))
    await m.setDoc(ref, { lifetime: !!e.lifetime, proUntil: e.proUntil ? m.Timestamp.fromMillis(e.proUntil) : null, updatedAt: m.serverTimestamp() })
  },
  async audit() {
    const { db, m } = await store()
    const s = await m.getDocs(m.query(m.collection(db, 'audit'), m.orderBy('at', 'desc'), m.limit(300)))
    return s.docs.map((d) => ({ id: d.id, ...d.data(), at: ts(d.data().at) }) as AuditRow)
  },
  async ping() {
    const t = performance.now()
    const { db, m } = await store()
    await m.getDoc(m.doc(db, 'config', 'app'))
    return Math.round(performance.now() - t)
  },
  async parserRules() {
    const { db, m } = await store()
    return (await m.getDocs(m.collection(db, 'parserRules'))).docs.map((d) => ({ id: d.id, ...d.data() }) as ParserRule)
  },
  async saveParserRule(r) {
    const { db, m } = await store()
    const { id, ...rest } = r
    const data = Object.fromEntries(Object.entries({ ...rest, updatedAt: Date.now() }).filter(([, v]) => v !== undefined && v !== ''))
    if (id) await m.setDoc(m.doc(db, 'parserRules', id), data)
    else await m.addDoc(m.collection(db, 'parserRules'), data)
  },
  async deleteParserRule(id) {
    const { db, m } = await store()
    await m.deleteDoc(m.doc(db, 'parserRules', id))
  },
  async campaigns() {
    const { db, m } = await store()
    const s = await m.getDocs(m.query(m.collection(db, 'campaigns'), m.orderBy('at', 'desc'), m.limit(100)))
    return s.docs.map((d) => ({ id: d.id, ...d.data(), at: ts(d.data().at) }) as Campaign)
  },
  sendPush: (title, body, segment) => call('sendPush', { title, body, segment }),
  async donationClicks() {
    const { db, m } = await store()
    const s = await m.getDocs(m.query(m.collection(db, 'donationClicks'), m.orderBy('at', 'desc'), m.limit(5000)))
    return s.docs.map((d) => ({ ...d.data(), at: ts(d.data().at) }) as DonationClick)
  },
  async notices() {
    const { db, m } = await store()
    const s = await m.getDocs(m.query(m.collection(db, 'notices'), m.orderBy('at', 'desc'), m.limit(100)))
    return s.docs.map((d) => ({ id: d.id, active: true, ...d.data(), at: ts(d.data().at) }) as AdminNotice)
  },
  async postNotice(n) {
    const { db, m } = await store()
    await m.addDoc(m.collection(db, 'notices'), { title: n.title, body: n.body, icon: n.icon || '📣', url: n.url || '', active: true, at: m.serverTimestamp() })
  },
  async setNoticeActive(id, active) {
    const { db, m } = await store()
    await m.updateDoc(m.doc(db, 'notices', id), { active })
  },
  async deleteNotice(id) {
    const { db, m } = await store()
    await m.deleteDoc(m.doc(db, 'notices', id))
  },
  async privacyRequests() {
    const { db, m } = await store()
    const s = await m.getDocs(m.query(m.collection(db, 'privacyRequests'), m.orderBy('at', 'desc'), m.limit(500)))
    return s.docs.map((d) => ({ id: d.id, ...d.data(), at: ts(d.data().at) }) as PrivacyRequest)
  },
  async reports() {
    const { db, m } = await store()
    const d = (await m.getDoc(m.doc(db, 'config', 'reports'))).data()
    return { weekly: d?.weekly ?? true, to: d?.to ?? '' }
  },
  async saveReports(r) {
    const { db, m } = await store()
    await m.setDoc(m.doc(db, 'config', 'reports'), r, { merge: true })
  },
  sendReportNow: () => call('sendReportNow', {}),
  async mfaEnrolled() {
    const { auth, m } = await fb()
    return !!auth.currentUser && m.multiFactor(auth.currentUser).enrolledFactors.length > 0
  },
  integrations: () => call('getIntegrations', {}),
  setAuthProvider: (p, input) => call('setAuthProvider', { provider: p, ...input }),
  setDomains: (domains) => call('setAuthorizedDomains', { domains }),
  setTotp: (on) => call('setTotpMfa', { enabled: on }),
  setSecret: (name, value) => call('setSecret', { name, value }),
  async savePublic(patch) {
    const { db, m } = await store()
    await m.setDoc(m.doc(db, 'config', 'public'), Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)), { merge: true })
  },
  async startMfa() {
    const { auth, m } = await fb()
    const u = auth.currentUser
    if (!u) throw new Error('Sign in again.')
    const session = await m.multiFactor(u).getSession()
    const secret = await m.TotpMultiFactorGenerator.generateSecret(session)
    const qr = await qrDataUrl(secret.generateQrCodeUrl(u.email ?? 'admin', 'Money Note Admin'))
    return {
      qr,
      secret: secret.secretKey,
      finish: async (code) => {
        await m.multiFactor(u).enroll(m.TotpMultiFactorGenerator.assertionForEnrollment(secret, code), 'Authenticator app')
      },
    }
  },
}

// ───────────────────────── Demo (sample data, no backend) ─────────────────────────
function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
}

function makeDemo(): Source {
  const r = seeded(42)
  const DAY = 86400000
  const now = Date.now()
  const first = ['Aisha', 'Omar', 'Fatima', 'Rahul', 'Priya', 'John', 'Sara', 'Ali', 'Maria', 'Ahmed', 'Nour', 'Arjun', 'Layla', 'David', 'Zara', 'Yusuf', 'Meera', 'Hassan']
  const last = ['Khan', 'Ali', 'Nair', 'Smith', 'Hassan', 'Menon', 'Rahman', 'Garcia', 'Patel', 'Saeed']
  const countries = ['United Arab Emirates', 'India', 'Saudi Arabia', 'Qatar', 'Oman', 'United Kingdom', 'Pakistan', 'Philippines']
  const plats = ['ios', 'ios', 'android', 'android', 'android', 'web', 'desktop']
  const users: UserRow[] = Array.from({ length: 248 }, (_, i) => {
    const created = now - Math.floor(Math.pow(r(), 1.6) * 120) * DAY - Math.floor(r() * DAY)
    const active = Math.min(now, created + Math.floor(r() * (now - created)))
    const recent = r() < 0.45 ? now - Math.floor(r() * 2 * DAY) : active
    const f = first[Math.floor(r() * first.length)]
    const l = last[Math.floor(r() * last.length)]
    const tx = Math.floor(r() * 600)
    return {
      uid: 'demo' + i,
      name: `${f} ${l}`,
      email: `${f}.${l}${i}@example.com`.toLowerCase(),
      country: countries[Math.floor(r() * countries.length)],
      platform: plats[Math.floor(r() * plats.length)],
      version: r() < 0.8 ? '1.0.0' : '0.9.4',
      createdAt: created,
      lastActiveAt: recent,
      disabled: r() < 0.01,
      stats: { transactions: tx, accounts: 1 + Math.floor(r() * 4), budgets: Math.floor(r() * 3), goals: Math.floor(r() * 3), categories: 22, captured: r() < 0.55 ? Math.floor(tx * r() * 0.6) : 0, planned: Math.floor(r() * 4) },
    }
  }).sort((a, b) => b.lastActiveAt - a.lastActiveAt)
  const msgs = [
    ['idea', 'Please add a dark blue theme and Arabic language!'],
    ['bug', 'SMS from my bank was not detected (ADCB).'],
    ['question', 'How do I move money from Wallet to Savings?'],
    ['idea', 'Would love a widget for my home screen.'],
    ['bug', 'Receipt scan read the wrong total on a long receipt.'],
    ['other', 'Best expense app I have used. Thank you!'],
  ]
  let tickets: Ticket[] = msgs.map(([kind, message], i) => ({
    id: 't' + i,
    uid: users[i * 7].uid,
    kind,
    message,
    rating: kind === 'other' ? 5 : 3 + Math.floor(r() * 3),
    platform: users[i * 7].platform,
    version: '1.0.0',
    status: i < 3 ? 'open' : i < 4 ? 'progress' : 'resolved',
    at: now - i * 9 * 3600000,
  }))
  let errors: ErrorRow[] = Array.from({ length: 23 }, (_, i) => {
    const m = ["Cannot read properties of undefined (reading 'amount')", 'Network request failed', 'QuotaExceededError: storage full', 'Failed to fetch dynamically imported module'][i % 4]
    return { id: 'e' + i, message: m, stack: `at TxForm (TxSheet.tsx:120)\nat renderWithHooks\n…`, uid: users[i].uid, platform: plats[i % plats.length], version: i % 5 ? '1.0.0' : '0.9.4', screen: '/', at: now - Math.floor(r() * 6 * DAY) }
  }).sort((a, b) => b.at - a.at)
  let config: AppConfig = { announcement: null, maintenance: { on: false }, minVersion: '0.9.0', donation: { enabled: true, url: '' } }
  let staff: StaffRow[] = [{ uid: 's1', email: 'support@example.com', name: 'Support Team', perms: ['support', 'users.view', 'errors'], addedAt: now - 12 * DAY }]
  const audit: AuditRow[] = [
    { id: 'a1', actor: 'owner', action: 'staff.add', detail: { email: 'support@example.com' }, at: now - 12 * DAY },
    { id: 'a0', actor: 'cli', action: 'owner.create', detail: { email: 'you@example.com' }, at: now - 30 * DAY },
  ]
  let rules: ParserRule[] = [
    { id: 'r1', name: 'ADCB card purchase', match: 'ADCB', pattern: 'AED\\s?(?<amount>[\\d,.]+).*?card ending (?<card>\\d{4}) at (?<merchant>[A-Z0-9 &.\\-]+?)(?: on|\\.)', type: 'expense', currency: 'AED', active: true },
  ]
  let campaigns: Campaign[] = [{ id: 'c1', title: 'Widgets are here 🎉', body: 'Add Money Note to your home screen.', segment: {}, targeted: 212, sent: 205, failed: 7, at: now - 5 * DAY }]
  const clicks: DonationClick[] = Array.from({ length: 96 }, (_, i) => ({ at: now - Math.floor(r() * 45 * DAY), platform: plats[i % plats.length], source: i % 3 ? 'prompt' : 'menu' }) as DonationClick).sort((a, b) => b.at - a.at)
  const privacy: PrivacyRequest[] = [
    { id: 'p1', uid: users[3].uid, type: 'export', status: 'done', at: now - 2 * DAY },
    { id: 'p2', uid: 'deleted', type: 'delete', status: 'done', at: now - 9 * DAY },
  ]
  let reports: ReportsConfig = { weekly: true, to: 'you@example.com' }
  let notices: AdminNotice[] = [{ id: 'n1', title: 'New: Investments 📈', body: 'Track stocks, gold and deposits in More → Investments.', icon: '📈', active: true, at: now - 2 * DAY }]
  let mfa = false
  const integ: Integrations = {
    providers: {
      email: { enabled: true },
      google: { enabled: true, clientId: '1234567890-demo.apps.googleusercontent.com', secretSet: true, last4: 'x9Qa' },
      facebook: { enabled: false, clientId: '', secretSet: false, last4: null },
      apple: { enabled: false, clientId: '', teamId: '', keyId: '', bundleId: '', secretSet: false, last4: null },
    },
    authorizedDomains: ['localhost', 'mony-note.web.app', 'mony-note.firebaseapp.com'],
    totpMfa: true,
    secrets: { fxApiKey: { set: false, last4: null, updatedAt: null } },
    publicConfig: { auth: { email: true, google: true, facebook: false, apple: false } },
  }
  const wait = <T>(v: T) => new Promise<T>((res) => setTimeout(() => res(structuredClone(v)), 250 + Math.random() * 250))
  const me: Admin = { uid: 'owner', email: 'you@example.com', name: 'You (demo owner)', role: 'owner', perms: [], mfa: true }
  let signedIn = sessionStorage.getItem('demo-admin') === '1'
  return {
    demo: true,
    me: async () => (signedIn ? me : null),
    signIn: async () => ((signedIn = true), sessionStorage.setItem('demo-admin', '1'), me),
    signInGoogle: async () => ((signedIn = true), sessionStorage.setItem('demo-admin', '1'), me),
    signOut: async () => {
      signedIn = false
      sessionStorage.removeItem('demo-admin')
    },
    users: () => wait(users),
    tickets: () => wait(tickets),
    setTicket: async (id, p) => void (tickets = tickets.map((t) => (t.id === id ? { ...t, ...p } : t))),
    errors: () => wait(errors),
    deleteErrors: async (ids) => void (errors = errors.filter((e) => !ids.includes(e.id))),
    config: () => wait(config),
    saveConfig: async (c) => void (config = { ...config, ...c }),
    staff: () => wait(staff),
    addStaff: async (email, name, perms) => {
      staff = [...staff, { uid: 's' + Date.now(), email, name, perms, addedAt: Date.now() }]
      audit.unshift({ id: 'a' + Date.now(), actor: 'owner', action: 'staff.add', detail: { email, perms }, at: Date.now() })
      return { setupLink: 'https://example.com/__/auth/action?mode=resetPassword&demo=1' }
    },
    updateStaff: async (uid, perms) => void (staff = staff.map((s) => (s.uid === uid ? { ...s, perms } : s))),
    removeStaff: async (uid) => void (staff = staff.filter((s) => s.uid !== uid)),
    setUserDisabled: async (uid, disabled) => {
      const u = users.find((x) => x.uid === uid)
      if (u) u.disabled = disabled
    },
    entitlements: async () => ({ ...demoEnts }),
    setEntitlement: async (uid, e) => {
      if (e) demoEnts[uid] = e
      else delete demoEnts[uid]
    },
    audit: () => wait(audit),
    ping: async () => 40 + Math.round(Math.random() * 40),
    parserRules: () => wait(rules),
    saveParserRule: async (x) => {
      rules = x.id ? rules.map((y) => (y.id === x.id ? x : y)) : [...rules, { ...x, id: 'r' + Date.now() }]
    },
    deleteParserRule: async (id) => void (rules = rules.filter((x) => x.id !== id)),
    campaigns: () => wait(campaigns),
    sendPush: async (title, body, segment) => {
      const targeted = users.filter((u) => (!segment.platform || u.platform === segment.platform) && (!segment.inactiveDays || now - u.lastActiveAt > segment.inactiveDays * DAY)).length
      const c = { id: 'c' + Date.now(), title, body, segment, targeted, sent: Math.round(targeted * 0.96), failed: Math.round(targeted * 0.04), at: Date.now() }
      campaigns = [c, ...campaigns]
      return c
    },
    donationClicks: () => wait(clicks),
    notices: () => wait(notices),
    postNotice: async (n) => void (notices = [{ ...n, id: 'n' + Date.now(), active: true, at: Date.now() }, ...notices]),
    setNoticeActive: async (id, active) => void (notices = notices.map((x) => (x.id === id ? { ...x, active } : x))),
    deleteNotice: async (id) => void (notices = notices.filter((x) => x.id !== id)),
    privacyRequests: () => wait(privacy),
    reports: () => wait(reports),
    saveReports: async (x) => void (reports = x),
    sendReportNow: async () => {},
    mfaEnrolled: async () => mfa,
    integrations: () => wait(integ),
    setAuthProvider: async (p, input) => {
      const cur = integ.providers[p] as Record<string, unknown>
      Object.assign(cur, { enabled: input.enabled }, input.clientId ? { clientId: input.clientId } : {}, input.apple ?? {})
      if (input.clientSecret) Object.assign(cur, { secretSet: true, last4: input.clientSecret.slice(-4) })
      integ.publicConfig.auth = { ...integ.publicConfig.auth, [p]: input.enabled }
    },
    setDomains: async (domains) => void (integ.authorizedDomains = domains),
    setTotp: async (on) => void (integ.totpMfa = on),
    setSecret: async (name, value) => void (integ.secrets[name] = { set: !!value, last4: value ? value.slice(-4) : null, updatedAt: Date.now() }),
    savePublic: async (patch) => void Object.assign(integ.publicConfig, patch),
    startMfa: async () => ({
      qr: await qrDataUrl('otpauth://totp/Money%20Note%20Admin:you@example.com?secret=DEMODEMODEMODEMO&issuer=Money%20Note%20Admin'),
      secret: 'DEMO DEMO DEMO DEMO',
      finish: async (code) => {
        if (!/^\d{6}$/.test(code)) throw new Error('Enter the 6-digit code.')
        mfa = true
      },
    }),
  }
}

let demoSource: Source | null = null
export function getSource(demo: boolean): Source {
  if (demo || !authConfigured) return (demoSource ??= makeDemo())
  return live
}
export { authConfigured }
