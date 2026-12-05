/**
 * Accounts & sign-in (Firebase Authentication).
 * Supports email/password, Google, Apple and Facebook, password reset emails and "remember me".
 * Firebase is loaded lazily, so the app still opens instantly, and it works offline without an account (guest mode).
 *
 * Setup: copy `.env.example` to `.env.local` and fill in your Firebase web config (see README).
 */
import type { Auth, User as FbUser } from 'firebase/auth'

const cfg = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
}
export const firebaseConfig = cfg
const RECAPTCHA_KEY = import.meta.env.VITE_RECAPTCHA_ENTERPRISE_KEY as string | undefined

export const authConfigured = !!(cfg.apiKey && cfg.authDomain && cfg.projectId)

export type SocialProvider = 'google' | 'apple' | 'facebook'

export interface AppUser {
  uid: string
  email: string | null
  name: string | null
  photo: string | null
  provider: 'password' | SocialProvider | 'guest'
  verified: boolean
}

let authP: Promise<{ auth: Auth; m: typeof import('firebase/auth') }> | null = null
let appP: Promise<import('firebase/app').FirebaseApp> | null = null

/** Shared Firebase app instance (lazy) */
export function firebaseApp() {
  if (!authConfigured) return Promise.reject(new AuthError('not-configured'))
  appP ??= import('firebase/app').then(async ({ initializeApp }) => {
    const app = initializeApp(cfg)
    // App Check: proves requests come from the real Money Note app (blocks bots / fake clients)
    if (RECAPTCHA_KEY) {
      const ac = await import('firebase/app-check')
      ac.initializeAppCheck(app, { provider: new ac.ReCaptchaEnterpriseProvider(RECAPTCHA_KEY), isTokenAutoRefreshEnabled: true })
    }
    return app
  })
  return appP
}

export function fb() {
  if (!authConfigured) return Promise.reject(new AuthError('not-configured'))
  authP ??= (async () => {
    const [app, m] = await Promise.all([firebaseApp(), import('firebase/auth')])
    // Phones (iPhone/Android app): the default web setup loads a hidden sign-in frame from the auth domain,
    // which never finishes inside the app's web view — every sign-in / sign-up then waits forever.
    // "App mode" keeps the session in IndexedDB and skips that frame.
    const native = !!(globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
    let auth: Auth
    if (native) {
      try {
        auth = m.initializeAuth(app, { persistence: [m.indexedDBLocalPersistence, m.browserLocalPersistence] })
      } catch {
        auth = m.getAuth(app) // already initialised
      }
    } else auth = m.getAuth(app)
    auth.useDeviceLanguage()
    return { auth, m }
  })()
  return authP
}

export class AuthError extends Error {
  code: string
  constructor(code: string) {
    super(friendly(code))
    this.code = code
  }
}

function friendly(code: string) {
  const c = code.replace('auth/', '')
  const map: Record<string, string> = {
    'not-configured': 'Online accounts are not connected yet. You can continue without an account.',
    'invalid-credential': 'Email or password is incorrect.',
    'wrong-password': 'Email or password is incorrect.',
    // same message as a wrong password, so nobody can find out which e-mails have an account
    'user-not-found': 'Email or password is incorrect.',
    'email-already-in-use': 'An account with this email already exists. Try signing in.',
    'weak-password': 'Use at least 12 characters (a short sentence works well).',
    'password-does-not-meet-requirements': 'Use at least 12 characters (a short sentence works well).',
    'invalid-email': 'That email address looks wrong.',
    'too-many-requests': 'Too many attempts. Please wait a moment and try again.',
    'network-request-failed': 'No internet connection.',
    timeout: 'The server is taking too long. Check your internet and try again.',
    'popup-closed-by-user': 'Sign-in was cancelled.',
    'cancelled-popup-request': 'Sign-in was cancelled.',
    'popup-blocked': 'Your browser blocked the sign-in window. Allow pop-ups and try again.',
    'account-exists-with-different-credential': 'This email is already linked to another sign-in method. Use that one.',
    'requires-recent-login': 'For security, please sign in again and retry.',
    'operation-not-allowed': 'This sign-in method is not enabled yet.',
    'social-cancelled': 'Sign-in was cancelled.',
    'social-failed': 'Could not sign in. Please try again.',
  }
  return map[c] ?? 'Something went wrong. Please try again.'
}

async function wrap<T>(fn: () => Promise<T>, ms = 30_000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      fn(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new AuthError('timeout')), ms)
      }),
    ])
  } catch (e) {
    if (e instanceof AuthError) throw e
    throw new AuthError((e as { code?: string }).code ?? 'unknown')
  } finally {
    clearTimeout(timer)
  }
}

function toUser(u: FbUser): AppUser {
  const pid = u.providerData[0]?.providerId ?? 'password'
  const provider = pid === 'google.com' ? 'google' : pid === 'apple.com' ? 'apple' : pid === 'facebook.com' ? 'facebook' : 'password'
  return { uid: u.uid, email: u.email, name: u.displayName, photo: u.photoURL, provider, verified: u.emailVerified }
}

const isNative = () => !!(globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()

async function persistence(remember: boolean) {
  const { auth, m } = await fb()
  // in the app, "remember me" always keeps you signed in (the app has no browser tabs to close)
  if (isNative()) return
  await m.setPersistence(auth, remember ? m.browserLocalPersistence : m.browserSessionPersistence)
}

export function signIn(email: string, password: string, remember: boolean) {
  return wrap(async () => {
    await persistence(remember)
    const { auth, m } = await fb()
    return toUser((await m.signInWithEmailAndPassword(auth, email.trim(), password)).user)
  })
}

export function signUp(name: string, email: string, password: string, remember: boolean) {
  return wrap(async () => {
    await persistence(remember)
    const { auth, m } = await fb()
    const { user } = await m.createUserWithEmailAndPassword(auth, email.trim(), password)
    if (name.trim()) await m.updateProfile(user, { displayName: name.trim() })
    m.sendEmailVerification(user).catch(() => {})
    return toUser(user)
  })
}

// ── Google / Apple inside the iPhone & Android app: the native sign-in sheet gives an ID token, Firebase signs in with it ──
// (OAuth client IDs are public identifiers, not secrets)
const GOOGLE_WEB_CLIENT = '956209392457-c5qbet0819del9ilkp6jhe6pmh0u6dbm.apps.googleusercontent.com'
const GOOGLE_IOS_CLIENT = '956209392457-h8ac6fh0kl29p3uapddkef76ggn1d1mm.apps.googleusercontent.com'
const nativePlatform = () => (globalThis as { Capacitor?: { getPlatform?: () => string } }).Capacitor?.getPlatform?.() ?? 'web'
/** which sign-in buttons the phone app can show: Google on iPhone + Android, Apple on iPhone */
export const nativeSocialAvailable = (p: SocialProvider) => (p === 'google' && ['ios', 'android'].includes(nativePlatform())) || (p === 'apple' && nativePlatform() === 'ios')

type SL = typeof import('@capgo/capacitor-social-login').SocialLogin
// kept in a plain object: a Capacitor plugin returned from a promise never resolves (it looks "thenable")
let slP: Promise<{ sl: SL }> | null = null
function socialLogin() {
  slP ??= import('@capgo/capacitor-social-login').then(async ({ SocialLogin }) => {
    await SocialLogin.initialize({
      google: { webClientId: GOOGLE_WEB_CLIENT, iOSClientId: GOOGLE_IOS_CLIENT, iOSServerClientId: GOOGLE_WEB_CLIENT, mode: 'online' },
      ...(nativePlatform() === 'ios' ? { apple: {} } : {}),
    })
    return { sl: SocialLogin }
  })
  slP.catch(() => (slP = null))
  return slP
}

function randomNonce() {
  const b = crypto.getRandomValues(new Uint8Array(32))
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
}
async function sha256Hex(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, '0')).join('')
}

/** Native Google / Apple sheet → a Firebase credential (plus the name Apple shares only the first time) */
async function nativeCredential(p: SocialProvider, m: typeof import('firebase/auth')) {
  if (!nativeSocialAvailable(p)) throw new AuthError('operation-not-allowed')
  const { sl } = await socialLogin()
  try {
    if (p === 'google') {
      const r = await sl.login({ provider: 'google', options: { scopes: ['email', 'profile'] } })
      const idToken = (r.result as { idToken?: string | null }).idToken
      if (!idToken) throw new AuthError('social-failed')
      return { cred: m.GoogleAuthProvider.credential(idToken), name: null as string | null }
    }
    const raw = randomNonce()
    const r = await sl.login({ provider: 'apple', options: { scopes: ['email', 'name'], nonce: await sha256Hex(raw) } })
    const res = r.result as { idToken?: string | null; profile?: { givenName?: string | null; familyName?: string | null } }
    if (!res.idToken) throw new AuthError('social-failed')
    const name = [res.profile?.givenName, res.profile?.familyName].filter(Boolean).join(' ') || null
    return { cred: new m.OAuthProvider('apple.com').credential({ idToken: res.idToken, rawNonce: raw }), name }
  } catch (e) {
    if (e instanceof AuthError) throw e
    const msg = String((e as Error)?.message ?? e).toLowerCase()
    throw new AuthError(/cancel|1001|12501|dismiss/.test(msg) ? 'social-cancelled' : 'social-failed')
  }
}

/** Ask Google / Apple again right before deleting the account (Firebase wants a fresh sign-in) */
export function reauthWithSocial(p: SocialProvider) {
  return wrap(async () => {
    const { auth, m } = await fb()
    if (!auth.currentUser) throw new AuthError('requires-recent-login')
    if (isNative()) {
      const { cred } = await nativeCredential(p, m)
      await m.reauthenticateWithCredential(auth.currentUser, cred)
    } else {
      const provider = p === 'google' ? new m.GoogleAuthProvider() : p === 'facebook' ? new m.FacebookAuthProvider() : new m.OAuthProvider('apple.com')
      await m.reauthenticateWithPopup(auth.currentUser, provider)
    }
  }, 120_000)
}

export function signInWith(p: SocialProvider, remember: boolean) {
  return wrap(async () => {
    await persistence(remember)
    const { auth, m } = await fb()
    if (isNative()) {
      const { cred, name } = await nativeCredential(p, m)
      const { user } = await m.signInWithCredential(auth, cred)
      if (name && !user.displayName) await m.updateProfile(user, { displayName: name }).catch(() => {})
      return toUser(user)
    }
    const provider =
      p === 'google' ? new m.GoogleAuthProvider() : p === 'facebook' ? new m.FacebookAuthProvider() : new m.OAuthProvider('apple.com')
    if (p === 'apple') {
      ;(provider as InstanceType<typeof m.OAuthProvider>).addScope('email')
      ;(provider as InstanceType<typeof m.OAuthProvider>).addScope('name')
    }
    return toUser((await m.signInWithPopup(auth, provider)).user)
  }, 120_000)
}

/** Always looks the same whether or not the e-mail has an account (no account enumeration). */
export function sendReset(email: string) {
  return wrap(async () => {
    const { auth, m } = await fb()
    try {
      await m.sendPasswordResetEmail(auth, email.trim())
    } catch (e) {
      if ((e as { code?: string }).code === 'auth/user-not-found') return
      throw e
    }
  })
}

/** Password rule for new / changed passwords (Firebase stores only a salted scrypt hash). */
export const MIN_PASSWORD = 12

export function changePassword(current: string, next: string) {
  return wrap(async () => {
    const { auth, m } = await fb()
    const u = auth.currentUser
    if (!u?.email) throw new AuthError('requires-recent-login')
    await m.reauthenticateWithCredential(u, m.EmailAuthProvider.credential(u.email, current))
    await m.updatePassword(u, next)
  })
}

export function updateName(name: string) {
  return wrap(async () => {
    const { auth, m } = await fb()
    if (auth.currentUser) await m.updateProfile(auth.currentUser, { displayName: name })
  })
}

export function resendVerification() {
  return wrap(async () => {
    const { auth, m } = await fb()
    if (auth.currentUser) await m.sendEmailVerification(auth.currentUser)
  })
}

export function signOutUser() {
  return wrap(async () => {
    const { auth, m } = await fb()
    // forget the Google account on the phone too, so the next sign-in can pick another one
    if (isNative() && slP && auth.currentUser?.providerData.some((d) => d.providerId === 'google.com'))
      await slP.then(({ sl }) => sl.logout({ provider: 'google' })).catch(() => {})
    await m.signOut(auth)
  })
}

export function deleteUser() {
  return wrap(async () => {
    const { auth, m } = await fb()
    if (auth.currentUser) await m.deleteUser(auth.currentUser)
  })
}

/** Confirm the password again right before deleting (Firebase refuses to delete an account signed in long ago). */
export function reauthWithPassword(password: string) {
  return wrap(async () => {
    const { auth, m } = await fb()
    const u = auth.currentUser
    if (!u?.email) throw new AuthError('requires-recent-login')
    await m.reauthenticateWithCredential(u, m.EmailAuthProvider.credential(u.email, password))
  })
}

/** Subscribe to sign-in changes. Calls back with null when signed out. */
export function watchUser(cb: (u: AppUser | null) => void): () => void {
  if (!authConfigured) return () => {}
  let unsub = () => {}
  let alive = true
  fb()
    .then(({ auth, m }) => {
      if (alive) unsub = m.onAuthStateChanged(auth, (u) => cb(u ? toUser(u) : null))
    })
    .catch(() => {})
  return () => {
    alive = false
    unsub()
  }
}

export function passwordStrength(pw: string) {
  let s = 0
  if (pw.length >= 12) s++
  if (pw.length >= 16) s++
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++
  if (/\d/.test(pw)) s++
  if (/[^A-Za-z0-9]/.test(pw)) s++
  return Math.min(4, s) as 0 | 1 | 2 | 3 | 4
}
