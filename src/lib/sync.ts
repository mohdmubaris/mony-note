/**
 * Automatic sync between all devices signed in to the same account.
 *
 *   this device ──merge──► one encrypted copy in users/{uid}/sync/* ◄──merge── other devices
 *
 * • Starts by itself after sign-in. A new device gets everything at once.
 * • Every change is uploaded a moment later; other open devices update live.
 * • Works offline: changes wait and go up when the connection is back.
 * • The copy is gzip + AES-256-GCM encrypted. Its key lives in the account's private area,
 *   which only the signed-in owner can read (Firestore rules), never staff or the admin dashboard.
 */
import { db } from '../db'
import { authConfigured, fb, firebaseApp } from './auth'
import { applySnapshot, buildSnapshot, isDirty, migrateIds, onLocalChange, setDirty, type Snapshot } from './syncCore'

export type SyncState = 'off' | 'syncing' | 'synced' | 'offline' | 'error' | 'verify'
export interface SyncStatus {
  state: SyncState
  at: number | null
  error?: string
  /** while a download is merged in: how far it is (0–1) and how many records */
  progress?: SyncProgress
}
export interface SyncProgress {
  phase: 'download' | 'merge'
  /** 0–1 */
  pct: number
  done: number
  total: number
  /** a big catch-up (new device / many changes): show the bar */
  big: boolean
}

const CHUNK = 700_000
let status: SyncStatus = { state: 'off', at: Number(localStorage.getItem('sync-at')) || null }
const listeners = new Set<(s: SyncStatus) => void>()
const set = (s: Partial<SyncStatus>) => {
  status = { ...status, ...s }
  if (s.at) localStorage.setItem('sync-at', String(s.at))
  listeners.forEach((l) => l(status))
}
export const syncStatus = () => status

// Alerts made from your own data (budgets, bills, friends…) stay quiet while a sync merges records in,
// and for a short moment after, so a returning user isn't flooded with alerts about old data.
let quietUntil = 0
let shownBar = false
/** true when the last sync showed the progress bar (it already says "synced", so no extra toast) */
export const syncShowedBar = () => shownBar
export const syncQuiet = () => status.state === 'syncing' || Date.now() < quietUntil
export function onSyncStatus(l: (s: SyncStatus) => void) {
  listeners.add(l)
  return () => void listeners.delete(l)
}

// ───────── crypto helpers ─────────
const b64 = (u: Uint8Array) => {
  let s = ''
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000))
  return btoa(s)
}
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
async function seal(key: CryptoKey, obj: unknown) {
  const gz = new Uint8Array(await new Response(new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer())
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, gz))
  return { iv: b64(iv), ct: b64(ct) }
}
async function unseal<T>(key: CryptoKey, iv: string, ct: string): Promise<T> {
  const gz = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) as BufferSource }, key, unb64(ct) as BufferSource)
  return JSON.parse(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).text())
}

// ───────── session ─────────
type FS = typeof import('firebase/firestore')
interface Ctx {
  uid: string
  m: FS
  store: import('firebase/firestore').Firestore
  key: CryptoKey
}
let ctx: Ctx | null = null
let unsub: (() => void) | null = null
let timer: ReturnType<typeof setTimeout> | null = null
let queue: Promise<unknown> = Promise.resolve()
let device = localStorage.getItem('sync-device')
if (!device) localStorage.setItem('sync-device', (device = crypto.randomUUID()))

const revKey = (uid: string) => 'sync-rev:' + uid
const getRev = (uid: string) => {
  const v = localStorage.getItem(revKey(uid))
  return v == null ? null : Number(v)
}
const setRev = (uid: string, rev: number) => localStorage.setItem(revKey(uid), String(rev))

/** serialize all sync work (never two pulls/pushes at once) */
const run = <T,>(fn: () => Promise<T>) => {
  const p = queue.then(fn, fn)
  queue = p.catch(() => {})
  return p
}

async function accountKey(m: FS, store: Ctx['store'], uid: string): Promise<CryptoKey> {
  const ref = m.doc(store, 'users', uid, 'sync', 'key')
  const raw = await m.runTransaction(store, async (tx) => {
    const s = await tx.get(ref)
    if (s.exists()) return s.get('k') as string
    const k = b64(crypto.getRandomValues(new Uint8Array(32)))
    tx.set(ref, { k, at: m.serverTimestamp() })
    return k
  })
  return crypto.subtle.importKey('raw', unb64(raw) as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

class Conflict extends Error {}

/** Download the account copy and merge it in. Returns the number of records changed here. */
async function pull(c: Ctx): Promise<number> {
  const { m, store, uid } = c
  for (let attempt = 0; attempt < 3; attempt++) {
    const meta = await m.getDoc(m.doc(store, 'users', uid, 'sync', 'meta'))
    if (!meta.exists()) return 0
    const rev = meta.get('rev') as number
    if (rev === getRev(uid)) return 0
    const firstSync = getRev(uid) == null
    const chunks = (meta.get('chunks') as number) || 1
    // a new device, or a big copy: show the progress bar from the start
    const big = firstSync || ((meta.get('size') as number) ?? 0) > CHUNK
    quietUntil = Date.now() + 30_000
    let got = 0
    shownBar = big
    const bar = (p: Omit<SyncProgress, 'big'>) => set({ progress: { ...p, big } })
    bar({ phase: 'download', pct: 0.02, done: 0, total: chunks })
    const parts = await Promise.all(
      Array.from({ length: chunks }, (_, i) =>
        m.getDoc(m.doc(store, 'users', uid, 'sync', 'c' + i)).then((p) => {
          got++
          bar({ phase: 'download', pct: 0.02 + (got / chunks) * 0.38, done: got, total: chunks })
          return p
        }),
      ),
    )
    if (parts.some((p) => p.get('rev') !== rev)) continue // another device was writing — read again
    const snap = await unseal<Snapshot>(c.key, meta.get('iv'), parts.map((p) => p.get('d')).join(''))
    // this device's data belongs to another account → show this account's data instead of mixing them
    const owner = localStorage.getItem('sync-owner')
    const n = await applySnapshot(db, snap, firstSync, firstSync && !!owner && owner !== uid, (done, total) =>
      bar({ phase: 'merge', pct: 0.4 + (total ? done / total : 1) * 0.6, done, total }),
    )
    // alerts about the merged data stay quiet until the screens have caught up
    quietUntil = Date.now() + 20_000
    localStorage.setItem('sync-owner', uid)
    setRev(uid, rev)
    return n
  }
  throw new Error('Sync is busy, will retry')
}

/** Upload this device's merged data (only if the account copy didn't change meanwhile). */
async function push(c: Ctx) {
  const { m, store, uid } = c
  setDirty(db, false) // edits made while uploading set it again
  const snap = await buildSnapshot(db)
  const { iv, ct } = await seal(c.key, snap)
  const chunks = Math.max(1, Math.ceil(ct.length / CHUNK))
  const metaRef = m.doc(store, 'users', uid, 'sync', 'meta')
  try {
    const rev = await m.runTransaction(store, async (tx) => {
      const meta = await tx.get(metaRef)
      const cur = meta.exists() ? (meta.get('rev') as number) : null
      // someone uploaded since my last download → download + merge first (no copy is ever overwritten blindly)
      if (cur != null && cur !== getRev(uid)) throw new Conflict()
      const next = (cur ?? 0) + 1
      for (let i = 0; i < chunks; i++) tx.set(m.doc(store, 'users', uid, 'sync', 'c' + i), { rev: next, d: ct.slice(i * CHUNK, (i + 1) * CHUNK) })
      for (let i = chunks; i < ((meta.exists() && (meta.get('chunks') as number)) || 0); i++) tx.delete(m.doc(store, 'users', uid, 'sync', 'c' + i))
      tx.set(metaRef, { rev: next, chunks, iv, size: ct.length, device, at: m.serverTimestamp() })
      return next
    })
    setRev(uid, rev)
    localStorage.setItem('sync-owner', uid)
  } catch (e) {
    setDirty(db, true)
    throw e
  }
}

/** pull → merge → push if needed (with a retry when another device wrote at the same moment) */
async function cycle(): Promise<number> {
  const c = ctx
  if (!c) return 0
  let got = 0
  for (let i = 0; i < 4; i++) {
    got += await pull(c)
    if (!isDirty(db) && getRev(c.uid) != null) return got
    try {
      await push(c)
      return got
    } catch (e) {
      if (!(e instanceof Conflict)) throw e
    }
  }
  return got
}

/** Sync now (button, app back in front, connection back …) */
export function syncNow(): Promise<number> {
  if (!ctx) return Promise.resolve(0)
  return run(async () => {
    if (!navigator.onLine) {
      set({ state: 'offline' })
      return 0
    }
    set({ state: 'syncing' })
    try {
      const n = await cycle()
      set({ state: 'synced', at: Date.now(), error: undefined, progress: undefined })
      return n
    } catch (e) {
      const msg = (e as Error).message || String(e)
      set({ state: /offline|network|unavailable/i.test(msg) ? 'offline' : 'error', error: msg, progress: undefined })
      return 0
    }
  })
}

const soon = (ms = 2500) => {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => void syncNow(), ms)
}
const onVisible = () => (document.visibilityState === 'visible' ? soon(300) : isDirty(db) && void syncNow())
const onOnline = () => soon(300)

/**
 * Start syncing for the signed-in account. Calls `onFirst(n)` after the first sync
 * (n = records that came from other devices). Returns a stop function.
 */
export async function startSync(onFirst?: (n: number) => void): Promise<() => void> {
  if (!authConfigured) return () => {}
  const [{ auth }, app, m] = await Promise.all([fb(), firebaseApp(), import('firebase/firestore')])
  await auth.authStateReady()
  const uid = auth.currentUser?.uid
  if (!uid) return () => {}
  stopSync()
  await migrateIds(db)
  // e-mail/password accounts confirm their address first (the security rules require it for private data)
  const u = auth.currentUser!
  const usesPassword = u.providerData.length > 0 && u.providerData.every((p) => p.providerId === 'password')
  if (usesPassword && !u.emailVerified) {
    await u.reload().catch(() => {})
    if (!auth.currentUser?.emailVerified) {
      set({ state: 'verify' })
      // back from the e-mail app → check again
      const recheck = async () => {
        if (document.visibilityState !== 'visible') return
        await auth.currentUser?.reload().catch(() => {})
        if (auth.currentUser?.emailVerified) {
          document.removeEventListener('visibilitychange', recheck)
          await auth.currentUser.getIdToken(true).catch(() => {}) // new token with email_verified = true
          startSync(onFirst)
        }
      }
      document.addEventListener('visibilitychange', recheck)
      return () => document.removeEventListener('visibilitychange', recheck)
    }
    await auth.currentUser.getIdToken(true).catch(() => {})
  }
  const store = m.getFirestore(app)
  set({ state: 'syncing' })
  try {
    ctx = { uid, m, store, key: await accountKey(m, store, uid) }
  } catch (e) {
    set({ state: navigator.onLine ? 'error' : 'offline', error: (e as Error).message })
    // try again when the connection is back
    const retry = () => {
      window.removeEventListener('online', retry)
      startSync(onFirst)
    }
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }
  onLocalChange(db, () => soon())
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('online', onOnline)
  const first = await syncNow()
  onFirst?.(first)
  // live: another device uploaded → merge it in right away
  unsub = m.onSnapshot(
    m.doc(store, 'users', uid, 'sync', 'meta'),
    (s) => {
      if (s.exists() && s.get('rev') !== getRev(uid) && s.get('device') !== device) soon(200)
    },
    () => {},
  )
  return stopSync
}

export function stopSync() {
  unsub?.()
  unsub = null
  if (timer) clearTimeout(timer)
  onLocalChange(db, null)
  document.removeEventListener('visibilitychange', onVisible)
  window.removeEventListener('online', onOnline)
  ctx = null
  set({ state: 'off', progress: undefined })
}

/** Account deletion: removes everything stored for me online (sync copy + key, encrypted backup, profile). */
export async function deleteMyCloudData() {
  if (!authConfigured) return
  const [{ auth }, app, m] = await Promise.all([fb(), firebaseApp(), import('firebase/firestore')])
  await auth.authStateReady()
  const uid = auth.currentUser?.uid
  if (!uid) return
  stopSync()
  const store = m.getFirestore(app)
  await deleteCloudCopy().catch(() => {})
  const vault = await m.getDoc(m.doc(store, 'users', uid, 'vault', 'meta')).catch(() => null)
  const b = m.writeBatch(store)
  for (let i = 0; i < ((vault?.exists() && (vault.get('chunks') as number)) || 0); i++) b.delete(m.doc(store, 'users', uid, 'vault', 'c' + i))
  b.delete(m.doc(store, 'users', uid, 'vault', 'meta'))
  b.delete(m.doc(store, 'users', uid, 'sync', 'key'))
  b.delete(m.doc(store, 'users', uid))
  await b.commit()
}

/** Delete the account copy (used by "Erase everything"). */
export async function deleteCloudCopy() {
  if (!authConfigured) return
  const [{ auth }, app, m] = await Promise.all([fb(), firebaseApp(), import('firebase/firestore')])
  await auth.authStateReady()
  const uid = auth.currentUser?.uid
  if (!uid) return
  const store = m.getFirestore(app)
  const meta = await m.getDoc(m.doc(store, 'users', uid, 'sync', 'meta'))
  const b = m.writeBatch(store)
  for (let i = 0; i < ((meta.exists() && (meta.get('chunks') as number)) || 0); i++) b.delete(m.doc(store, 'users', uid, 'sync', 'c' + i))
  b.delete(m.doc(store, 'users', uid, 'sync', 'meta'))
  await b.commit()
  localStorage.removeItem(revKey(uid))
}
