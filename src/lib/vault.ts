/**
 * End-to-end encrypted cloud backup ("vault").
 *
 *  passphrase ──PBKDF2-SHA256 (310k rounds, random salt)──► AES-256-GCM key
 *  all local data ──JSON──► gzip ──► AES-GCM encrypt ──► chunks in users/{uid}/vault/*
 *
 * The passphrase never leaves the device. Firebase, the admin and staff only ever see random bytes.
 * If the passphrase is forgotten, the cloud copy cannot be recovered (by design).
 */
import { db, getSetting, setSetting } from '../db'
import { authConfigured, fb, firebaseApp } from './auth'
import { migrateIds, PHOTO_TABLES } from './syncCore'

const TABLES = ['accounts', 'categories', 'transactions', 'budgets', 'goals', 'planned', 'rules', 'widgets', 'people', 'debts', 'spaces', 'investments', 'water'] as const
const SKIP_SETTINGS = new Set(['pin', 'fx', 'session', 'vaultKey', 'vaultSalt', 'vault', 'seeded', 'icloudDir', 'icloudAuto'])
const CHUNK = 700_000 // base64 chars per Firestore doc (< 1 MiB limit)
const CHECK = 'mony-note-vault-v1'

const b64 = (buf: ArrayBuffer | Uint8Array) => {
  const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000))
  return btoa(s)
}
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

async function deriveKey(pass: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt as BufferSource, iterations: 310_000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'])
}
async function encrypt(key: CryptoKey, data: Uint8Array) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data as BufferSource)
  return { iv: b64(iv), ct: b64(ct) }
}
async function decrypt(key: CryptoKey, iv: string, ct: string) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) as BufferSource }, key, unb64(ct) as BufferSource))
}
async function gzip(s: string) {
  return new Uint8Array(await new Response(new Blob([s]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer())
}
async function gunzip(u: Uint8Array) {
  return new Response(new Blob([u as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
}

/** passphrase+salt → key; object → {iv, ct} (gzip + AES-GCM). Exported for testing. */
export { deriveKey }
export async function seal(key: CryptoKey, obj: unknown) {
  return encrypt(key, await gzip(JSON.stringify(obj)))
}
export async function open(key: CryptoKey, iv: string, ct: string) {
  return JSON.parse(await gunzip(await decrypt(key, iv, ct)))
}

async function ctx() {
  if (!authConfigured) throw new Error('Cloud backup needs an online account.')
  const [{ auth }, app, m] = await Promise.all([fb(), firebaseApp(), import('firebase/firestore')])
  await auth.authStateReady()
  const uid = auth.currentUser?.uid
  if (!uid) throw new Error('Sign in to an account to use cloud backup.')
  return { store: m.getFirestore(app), m, uid }
}

async function storedKey(): Promise<CryptoKey | null> {
  const raw = await getSetting<string | null>('vaultKey', null)
  return raw ? crypto.subtle.importKey('raw', unb64(raw) as BufferSource, 'AES-GCM', true, ['encrypt', 'decrypt']) : null
}

export interface VaultStatus {
  enabled: boolean
  auto: boolean
  lastBackup: number | null
}
export async function vaultStatus(): Promise<VaultStatus> {
  const v = await getSetting<{ auto?: boolean; lastBackup?: number } | null>('vault', null)
  return { enabled: !!(await getSetting('vaultKey', null)), auto: v?.auto ?? true, lastBackup: v?.lastBackup ?? null }
}

/** Does a cloud backup already exist for this account? (e.g. on a new phone) */
export async function cloudBackupInfo(): Promise<{ updatedAt: number; size: number } | null> {
  const { store, m, uid } = await ctx()
  const s = await m.getDoc(m.doc(store, 'users', uid, 'vault', 'meta'))
  if (!s.exists()) return null
  return { updatedAt: s.get('updatedAt')?.toMillis?.() ?? 0, size: s.get('size') ?? 0 }
}

/** First-time setup: creates the key from a passphrase and uploads the first backup */
export async function enableVault(pass: string) {
  if (pass.length < 8) throw new Error('Use at least 8 characters.')
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await deriveKey(pass, salt)
  await setSetting('vaultKey', b64(await crypto.subtle.exportKey('raw', key)))
  await setSetting('vaultSalt', b64(salt))
  await setSetting('vault', { auto: true, lastBackup: null })
  await backupNow()
}

export async function backupNow() {
  const key = await storedKey()
  const salt = await getSetting<string | null>('vaultSalt', null)
  if (!key || !salt) throw new Error('Set up cloud backup first.')
  const { store, m, uid } = await ctx()
  const data: Record<string, unknown[]> = {}
  // attachments never leave the device (privacy policy), and they would make the backup too big to upload
  for (const t of TABLES) data[t] = (await db.table(t).toArray()).map((r) => (r.photo ? { ...r, photo: undefined } : r))
  data.settings = (await db.settings.toArray()).filter((s) => !SKIP_SETTINGS.has(s.key))
  const { iv, ct } = await seal(key, { v: 1, at: Date.now(), data })
  const check = await encrypt(key, new TextEncoder().encode(CHECK))
  const chunks = Math.ceil(ct.length / CHUNK)
  const old = await m.getDoc(m.doc(store, 'users', uid, 'vault', 'meta'))
  const batch = m.writeBatch(store)
  for (let i = 0; i < chunks; i++) batch.set(m.doc(store, 'users', uid, 'vault', 'c' + i), { d: ct.slice(i * CHUNK, (i + 1) * CHUNK) })
  for (let i = chunks; i < (old.get('chunks') ?? 0); i++) batch.delete(m.doc(store, 'users', uid, 'vault', 'c' + i))
  batch.set(m.doc(store, 'users', uid, 'vault', 'meta'), { v: 1, salt, iv, chunks, size: ct.length, check, updatedAt: m.serverTimestamp() })
  await batch.commit()
  const v = await getSetting<{ auto?: boolean }>('vault', {})
  await setSetting('vault', { ...v, lastBackup: Date.now() })
}

/** Restore on a new device (or after reinstall) with the passphrase */
export async function restoreFromCloud(pass: string) {
  const { store, m, uid } = await ctx()
  const meta = await m.getDoc(m.doc(store, 'users', uid, 'vault', 'meta'))
  if (!meta.exists()) throw new Error('No cloud backup found for this account.')
  const salt = unb64(meta.get('salt'))
  const key = await deriveKey(pass, salt)
  try {
    const c = meta.get('check')
    const ok = new TextDecoder().decode(await decrypt(key, c.iv, c.ct))
    if (ok !== CHECK) throw new Error()
  } catch {
    throw new Error('Wrong passphrase.')
  }
  let ct = ''
  for (let i = 0; i < meta.get('chunks'); i++) ct += (await m.getDoc(m.doc(store, 'users', uid, 'vault', 'c' + i))).get('d')
  const json = await open(key, meta.get('iv'), ct)
  await db.transaction('rw', [...TABLES.map((t) => db.table(t)), db.settings], async () => {
    for (const t of TABLES) {
      // attachments are not in the backup: keep the ones already on this device
      const photos = new Map<unknown, string>()
      if (PHOTO_TABLES.has(t)) await db.table(t).each((r) => void (r.photo && photos.set(r.id, r.photo)))
      const rows = ((json.data[t] ?? []) as { id?: unknown; photo?: string }[]).map((r) => (!r.photo && photos.has(r.id) ? { ...r, photo: photos.get(r.id) } : r))
      await db.table(t).clear()
      await db.table(t).bulkAdd(rows)
    }
    await db.settings.bulkPut(json.data.settings ?? [])
  })
  await setSetting('vaultKey', b64(await crypto.subtle.exportKey('raw', key)))
  await setSetting('vaultSalt', meta.get('salt'))
  await setSetting('vault', { auto: true, lastBackup: Date.now() })
  await migrateIds(db)
}

export async function setAutoBackup(auto: boolean) {
  const v = await getSetting<object>('vault', {})
  await setSetting('vault', { ...v, auto })
}

/** Turn off and delete the cloud copy */
export async function disableVault() {
  try {
    const { store, m, uid } = await ctx()
    const meta = await m.getDoc(m.doc(store, 'users', uid, 'vault', 'meta'))
    const batch = m.writeBatch(store)
    for (let i = 0; i < (meta.get('chunks') ?? 0); i++) batch.delete(m.doc(store, 'users', uid, 'vault', 'c' + i))
    batch.delete(m.doc(store, 'users', uid, 'vault', 'meta'))
    await batch.commit()
  } finally {
    await db.settings.bulkDelete(['vaultKey', 'vaultSalt', 'vault'])
  }
}

/** Auto backup: runs when the app goes to background / every 15 min, only if data changed */
let dirty = true
let watching = false
export function watchChanges() {
  if (watching) return
  watching = true
  const mark = () => {
    dirty = true
  }
  for (const t of TABLES) {
    const tb = db.table(t)
    tb.hook('creating', mark)
    tb.hook('updating', mark)
    tb.hook('deleting', mark)
  }
}
export async function autoBackupTick() {
  if (!dirty) return
  const st = await vaultStatus()
  if (!st.enabled || !st.auto) return
  try {
    dirty = false
    await backupNow()
  } catch {
    dirty = true // offline – try later
  }
}
