/**
 * End-to-end encryption for Shared spaces.
 *
 *  • Every space has a random AES-256-GCM key. Shared items are encrypted with it on the device.
 *  • Every user has an ECDH P-256 key pair ("identity"). The public key is published to the space;
 *    the private key never leaves the device (it is included only inside the user's encrypted backup).
 *  • The space key is delivered to each member "wrapped" for their public key (ECDH + AES-GCM),
 *    so it never travels in an invite link and the server only ever sees ciphertext.
 */
import { getSetting, setSetting } from '../db'

const enc = new TextEncoder()
const dec = new TextDecoder()
export const b64 = (u: ArrayBuffer | Uint8Array) => {
  const a = u instanceof Uint8Array ? u : new Uint8Array(u)
  let s = ''
  for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000))
  return btoa(s)
}
export const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

export interface Identity {
  pub: JsonWebKey
  priv: JsonWebKey
}
export interface Wrapped {
  v: number
  epk: JsonWebKey
  iv: string
  ct: string
}
export interface Sealed {
  iv: string
  ct: string
}

const ECDH = { name: 'ECDH', namedCurve: 'P-256' } as const

/** This device's identity key pair (created once, kept in settings → included in the encrypted backup) */
export async function myIdentity(): Promise<Identity> {
  const have = await getSetting<Identity | null>('spaceIdentity', null)
  if (have) return have
  const kp = await crypto.subtle.generateKey(ECDH, true, ['deriveKey'])
  const id = { pub: await crypto.subtle.exportKey('jwk', kp.publicKey), priv: await crypto.subtle.exportKey('jwk', kp.privateKey) }
  await setSetting('spaceIdentity', id)
  return id
}

export async function newSpaceKey(): Promise<string> {
  return b64(crypto.getRandomValues(new Uint8Array(32)))
}

async function aes(raw: string) {
  return crypto.subtle.importKey('raw', unb64(raw) as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt'])
}
async function shared(priv: JsonWebKey, pub: JsonWebKey) {
  const [k, p] = await Promise.all([crypto.subtle.importKey('jwk', priv, ECDH, false, ['deriveKey']), crypto.subtle.importKey('jwk', pub, ECDH, false, [])])
  return crypto.subtle.deriveKey({ name: 'ECDH', public: p }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

/** Wrap the space key for one member's public key (fresh ephemeral key every time) */
export async function wrapFor(spaceKey: string, recipientPub: JsonWebKey, v: number): Promise<Wrapped> {
  const eph = await crypto.subtle.generateKey(ECDH, true, ['deriveKey'])
  const k = await shared(await crypto.subtle.exportKey('jwk', eph.privateKey), recipientPub)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, unb64(spaceKey) as BufferSource)
  return { v, epk: await crypto.subtle.exportKey('jwk', eph.publicKey), iv: b64(iv), ct: b64(ct) }
}

export async function unwrap(w: Wrapped, me: Identity): Promise<string> {
  const k = await shared(me.priv, w.epk)
  return b64(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(w.iv) as BufferSource }, k, unb64(w.ct) as BufferSource))
}

export async function seal(spaceKey: string, obj: unknown): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(spaceKey), enc.encode(JSON.stringify(obj)) as BufferSource)
  return { iv: b64(iv), ct: b64(ct) }
}

export async function open<T = unknown>(spaceKey: string, s: Sealed): Promise<T> {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(s.iv) as BufferSource }, await aes(spaceKey), unb64(s.ct) as BufferSource)
  return JSON.parse(dec.decode(pt))
}

/** Opaque, stable document id for an item (hides what kind of item it is and local ids) */
export async function opaqueId(spaceKey: string, owner: string, localKey: string) {
  const h = await crypto.subtle.digest('SHA-256', enc.encode(`${spaceKey}|${owner}|${localKey}`))
  return b64(h).replace(/[^A-Za-z0-9]/g, '').slice(0, 28)
}

export async function hashOf(obj: unknown) {
  return b64(await crypto.subtle.digest('SHA-256', enc.encode(JSON.stringify(obj)))).slice(0, 22)
}
