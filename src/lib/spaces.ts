/**
 * Shared spaces: couples, families, roommates, trips.
 *
 * Every member publishes ONLY what they chose to share (buildShareItems), end-to-end encrypted with
 * the space key. Everyone else's shared items arrive live (Firestore snapshot) and are decrypted on
 * the device. The server sees member ids, the space name and ciphertext — never amounts or notes.
 */
import { db, getSetting } from '../db'
import type { AppData } from '../store'
import type { SharedPayload, Sharing, Space, SpaceItem, SpaceKind, SpaceMember } from '../types'
import { authConfigured, fb, firebaseApp } from './auth'
import { dayKey, todayISO } from './format'
import { accountBalance, goalSaved } from './insights'
import { summarizeAll } from './ledger'
import { hashOf, myIdentity, newSpaceKey, opaqueId, open, seal, unwrap, wrapFor, type Identity, type Wrapped } from './spaceCrypto'

/** Neutral icons for every kind of group (not couple-specific) */
export const KIND_META: Record<SpaceKind, { label: string; icon: 'heart' | 'home' | 'key' | 'plane' | 'people'; color: string; hint: string }> = {
  couple: { label: 'Couple', icon: 'heart', color: '#FF375F', hint: 'You and your partner' },
  family: { label: 'Family', icon: 'home', color: '#FF9F0A', hint: 'Household money together' },
  roommates: { label: 'Roommates', icon: 'key', color: '#30B0C7', hint: 'Rent, bills and groceries' },
  trip: { label: 'Trip', icon: 'plane', color: '#0A84FF', hint: 'Travel spending with friends' },
  group: { label: 'Friends & groups', icon: 'people', color: '#5E5CE6', hint: 'Any group that shares money' },
}

export const MEMBER_COLORS = ['#0A84FF', '#FF375F', '#30D158', '#FF9F0A', '#BF5AF2', '#64D2FF', '#5E5CE6', '#FF6B35']

export function defaultSharing(kind: SpaceKind): Sharing {
  const base: Sharing = { paused: false, expenses: true, categories: 'all', income: false, savings: false, details: 'full', accounts: [], ledger: 'off', goals: false, since: dayKey(todayISO()) }
  if (kind === 'couple' || kind === 'family') return { ...base, income: true, savings: true, goals: true }
  if (kind === 'roommates') return { ...base, details: 'amounts' }
  return base
}

// ───────────────────────── what leaves my device ─────────────────────────
/** Builds the items I share into a space, strictly following MY sharing choices. */
export function buildShareItems(space: Space, d: AppData, myName: string): { localKey: string; data: SharedPayload }[] {
  const s = space.sharing
  const color = MEMBER_COLORS[space.members.findIndex((m) => m.uid === space.myUid) % MEMBER_COLORS.length] ?? MEMBER_COLORS[0]
  const accNames = s.accounts.map((id) => d.accMap.get(id)?.name).filter(Boolean) as string[]
  const out: { localKey: string; data: SharedPayload }[] = [
    { localKey: 'profile', data: { kind: 'profile', name: myName, color } },
    // transparency: everyone can see exactly what I share
    { localKey: 'sharing', data: { kind: 'sharing', s: { ...s, accounts: accNames } } },
  ]
  // space-level things I created (shared budgets / goals / my contributions) stay visible even when paused
  for (const b of space.mine.budgets) out.push({ localKey: 'sb:' + b.id, data: { kind: 'sbudget', ...b } })
  for (const g of space.mine.goals) out.push({ localKey: 'sg:' + g.id, data: { kind: 'sgoal', ...g } })
  for (const c of space.mine.contribs) out.push({ localKey: 'sc:' + c.id, data: { kind: 'contrib', ...c } })
  if (s.paused) return out

  const allowCat = (id?: number) => s.categories === 'all' || (id != null && s.categories.includes(d.catMap.get(id)?.name ?? '\u0000'))
  const txs = d.txs
    .filter((x) => dayKey(x.date) >= s.since)
    .filter((x) => (x.type === 'expense' && s.expenses && allowCat(x.categoryId)) || (x.type === 'income' && s.income) || (['saving', 'deposit', 'withdrawal'].includes(x.type) && s.savings && !x.debtId))
    .slice(0, 1500) // newest first
  for (const x of txs) {
    const c = x.categoryId != null ? d.catMap.get(x.categoryId) : undefined
    out.push({
      localKey: 'tx:' + x.id,
      data: {
        kind: 'tx',
        type: x.type,
        amount: x.amount,
        date: x.date,
        cat: c ? { name: c.name, emoji: c.emoji, color: c.color } : undefined,
        note: s.details === 'full' ? x.note || x.merchant || undefined : undefined,
        currency: x.currency,
      },
    })
  }
  for (const id of s.accounts) {
    const a = d.accMap.get(id)
    if (a && !a.archived) out.push({ localKey: 'acc:' + id, data: { kind: 'account', name: a.name, emoji: a.emoji, balance: Math.round(accountBalance(a, d.txs) * 100) / 100 } })
  }
  if (s.ledger !== 'off') {
    const l = summarizeAll(d.people, d.debts)
    out.push({ localKey: 'ledger', data: { kind: 'ledger', get: l.get, give: l.give, people: s.ledger === 'full' ? l.rows.filter((r) => r.balance !== 0).map((r) => ({ name: r.person.name, balance: r.balance })) : undefined } })
  }
  if (s.goals) for (const g of d.goals.filter((g) => !g.done)) out.push({ localKey: 'goal:' + g.id, data: { kind: 'goal', name: g.name, emoji: g.emoji, target: g.target, saved: goalSaved(g, d.txs) } })
  return out
}

// ───────────────────────── backend (Firebase) ─────────────────────────
async function fsx() {
  const [app, m] = await Promise.all([firebaseApp(), import('firebase/firestore')])
  return { store: m.getFirestore(app), m }
}
export async function currentUser() {
  if (!authConfigured) return null
  const { auth } = await fb()
  await auth.authStateReady()
  return auth.currentUser
}

export async function createSpace(name: string, emoji: string, kind: SpaceKind, myName: string): Promise<Space> {
  const u = await currentUser()
  if (!u) throw new Error('Sign in to an account to share with others.')
  const id = await myIdentity()
  const key = await newSpaceKey()
  const { store, m } = await fsx()
  const ref = m.doc(m.collection(store, 'spaces'))
  const wrapped = { [u.uid]: await wrapFor(key, id.pub, 1) }
  await m.setDoc(ref, { name: name.slice(0, 60), emoji, kind, ownerId: u.uid, memberIds: [u.uid], members: { [u.uid]: { name: myName.slice(0, 60), role: 'owner' } }, keyVersion: 1, wrapped, createdAt: m.serverTimestamp() })
  await m.setDoc(m.doc(store, 'spaces', ref.id, 'members', u.uid), { pub: id.pub, updatedAt: m.serverTimestamp() })
  const space: Space = { id: ref.id, name, emoji, kind, ownerId: u.uid, myUid: u.uid, members: [{ uid: u.uid, name: myName, role: 'owner' }], key, keyVersion: 1, sharing: defaultSharing(kind), mine: { budgets: [], goals: [], contribs: [] }, joinedAt: Date.now() }
  await db.spaces.put(space)
  return space
}

/** One-time invite link (expires in 7 days). The encryption key is NOT in the link. */
export async function createInvite(space: Space) {
  const { store, m } = await fsx()
  const token = [...crypto.getRandomValues(new Uint8Array(18))].map((b) => b.toString(16).padStart(2, '0')).join('')
  await m.setDoc(m.doc(store, 'spaces', space.id, 'invites', token), { by: space.myUid, maxUses: space.kind === 'couple' ? 1 : 10, uses: 0, expiresAt: m.Timestamp.fromMillis(Date.now() + 7 * 86400000) })
  // inside the phone / desktop apps the page runs on localhost → always hand out the public website link
  const local = !location.protocol.startsWith('http') || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)
  const base = local ? (import.meta.env.VITE_PUBLIC_URL as string | undefined) || 'https://mony-note.web.app/' : location.origin + location.pathname
  return `${base}?join=${space.id}.${token}`
}

export async function joinSpace(sid: string, token: string, myName: string): Promise<Space> {
  const u = await currentUser()
  if (!u) throw new Error('Sign in to an account to join.')
  if (!/^[A-Za-z0-9]{10,40}$/.test(sid) || !/^[a-f0-9]{24,80}$/.test(token)) throw new Error('This invite link is not valid.')
  const id = await myIdentity()
  const { store, m } = await fsx()
  const spaceRef = m.doc(store, 'spaces', sid)
  // One atomic write: add myself + use the invite once. The security rules check the invite
  // (exists, not expired, not used up), so this works without any server code.
  try {
    const b = m.writeBatch(store)
    b.update(spaceRef, { memberIds: m.arrayUnion(u.uid), [`members.${u.uid}`]: { name: myName.slice(0, 60) || 'Member', role: 'member' }, joinToken: token })
    b.update(m.doc(store, 'spaces', sid, 'invites', token), { uses: m.increment(1) })
    await b.commit()
  } catch (e) {
    // already a member (e.g. opened the link twice) → just continue
    const already = await m.getDoc(spaceRef).then((s) => (s.get('memberIds') as string[] | undefined)?.includes(u.uid)).catch(() => false)
    if (!already) throw new Error((e as { code?: string }).code === 'permission-denied' ? 'This invite has expired or was already used. Ask for a new link.' : 'Could not join. Check your connection and try again.')
  }
  const snap = await m.getDoc(spaceRef)
  const r = { name: snap.get('name') as string, emoji: snap.get('emoji') as string, kind: snap.get('kind') as SpaceKind, ownerId: snap.get('ownerId') as string }
  await m.setDoc(m.doc(store, 'spaces', sid, 'members', u.uid), { pub: id.pub, updatedAt: m.serverTimestamp() })
  const space: Space = { id: sid, name: r.name, emoji: r.emoji, kind: r.kind, ownerId: r.ownerId, myUid: u.uid, members: [], keyVersion: 0, sharing: defaultSharing(r.kind), mine: { budgets: [], goals: [], contribs: [] }, joinedAt: Date.now() }
  await db.spaces.put(space)
  return space
}

/** Remove my shared items + my public key, then take myself out of the space (rules allow only that) */
async function dropMe(space: Space) {
  const { store, m } = await fsx()
  const ref = m.doc(store, 'spaces', space.id)
  const snap = await m.getDoc(ref).catch(() => null)
  if (!snap?.exists()) return
  const memberIds = (snap.get('memberIds') as string[]) ?? []
  const me = space.myUid
  if (!memberIds.includes(me)) return
  const mine = await m.getDocs(m.query(m.collection(store, 'spaces', space.id, 'items'), m.where('owner', '==', me)))
  for (let i = 0; i < mine.docs.length; i += 400) {
    const b = m.writeBatch(store)
    mine.docs.slice(i, i + 400).forEach((d) => b.delete(d.ref))
    await b.commit()
  }
  await m.deleteDoc(m.doc(store, 'spaces', space.id, 'members', me)).catch(() => {})
  const others = memberIds.filter((x) => x !== me)
  if (!others.length) return void (await m.deleteDoc(ref)) // last one out: the space is deleted
  const upd: Record<string, unknown> = { memberIds: m.arrayRemove(me), [`members.${me}`]: m.deleteField(), [`wrapped.${me}`]: m.deleteField() }
  if (snap.get('ownerId') === me) Object.assign(upd, { ownerId: others[0], [`members.${others[0]}.role`]: 'owner' }) // hand over ownership
  await m.updateDoc(ref, upd)
}

export async function leaveSpace(space: Space) {
  if (!space.demo) await dropMe(space)
  await db.transaction('rw', [db.spaces, db.spaceItems], async () => {
    await db.spaceItems.where('sid').equals(space.id).delete()
    await db.spaces.delete(space.id)
  })
}

/** Owner removes someone: access is revoked by the server, then a NEW key is created for the rest */
export async function removeMember(space: Space, uid: string) {
  if (space.demo) {
    await db.spaceItems.where('sid').equals(space.id).filter((i) => i.owner === uid).delete()
    await db.spaces.update(space.id, { members: space.members.filter((m) => m.uid !== uid) })
    return
  }
  const { store, m } = await fsx()
  const ref = m.doc(store, 'spaces', space.id)
  // 1) take them out (owner only, checked by the rules) 2) delete their items 3) new key for everyone else
  await m.updateDoc(ref, { memberIds: m.arrayRemove(uid), [`members.${uid}`]: m.deleteField(), [`wrapped.${uid}`]: m.deleteField() })
  const theirs = await m.getDocs(m.query(m.collection(store, 'spaces', space.id, 'items'), m.where('owner', '==', uid)))
  for (let i = 0; i < theirs.docs.length; i += 400) {
    const b = m.writeBatch(store)
    theirs.docs.slice(i, i + 400).forEach((d) => b.delete(d.ref))
    await b.commit()
  }
  await m.deleteDoc(m.doc(store, 'spaces', space.id, 'members', uid)).catch(() => {})
  await rotateKey(space, uid)
}

async function rotateKey(space: Space, removed?: string) {
  const { store, m } = await fsx()
  const snap = await m.getDocs(m.collection(store, 'spaces', space.id, 'members'))
  const key = await newSpaceKey()
  const v = space.keyVersion + 1
  const wrapped: Record<string, Wrapped> = {}
  for (const d of snap.docs) if (d.id !== removed && d.get('pub')) wrapped[d.id] = await wrapFor(key, d.get('pub'), v)
  await m.updateDoc(m.doc(store, 'spaces', space.id), { keyVersion: v, wrapped })
  await db.spaces.update(space.id, { key, keyVersion: v, published: {} })
}

/** Encrypt & upload what changed in MY shared items (only diffs are written) */
export async function publish(space: Space, d: AppData) {
  if (!space.key) return
  const myName = ((d.settings.profile as { name?: string }) ?? {}).name || 'Me'
  const items = buildShareItems(space, d, myName)
  const next: Record<string, string> = {}
  const ups: { iid: string; payload: SharedPayload }[] = []
  for (const it of items) {
    const iid = await opaqueId(space.key, space.myUid, it.localKey)
    const h = await hashOf(it.data)
    next[iid] = h
    if (space.published?.[iid] !== h) ups.push({ iid, payload: it.data })
  }
  const dels = Object.keys(space.published ?? {}).filter((iid) => !(iid in next))
  if (!ups.length && !dels.length) return

  if (space.demo) {
    // local preview: my items go straight into the cache
    await db.transaction('rw', db.spaceItems, async () => {
      for (const iid of dels) await db.spaceItems.delete(`${space.id}|${iid}`)
      await db.spaceItems.bulkPut(ups.map((u) => ({ key: `${space.id}|${u.iid}`, sid: space.id, iid: u.iid, owner: space.myUid, data: u.payload, updatedAt: Date.now() })))
    })
  } else {
    const { store, m } = await fsx()
    const all = [...ups.map((u) => ({ t: 'u' as const, ...u })), ...dels.map((iid) => ({ t: 'd' as const, iid }))]
    for (let i = 0; i < all.length; i += 400) {
      const b = m.writeBatch(store)
      for (const op of all.slice(i, i + 400)) {
        const ref = m.doc(store, 'spaces', space.id, 'items', op.iid)
        if (op.t === 'd') b.delete(ref)
        else b.set(ref, { owner: space.myUid, v: space.keyVersion, ...(await seal(space.key, op.payload)), updatedAt: m.serverTimestamp() })
      }
      await b.commit()
    }
  }
  await db.spaces.update(space.id, { published: next })
}

/** Live connection to one space: membership, key delivery, and everyone's shared items */
export function subscribeSpace(space: Space, onChange?: () => void): () => void {
  if (space.demo || !authConfigured) return () => {}
  let stop: (() => void)[] = []
  let alive = true
  let id: Identity | null = null
  ;(async () => {
    const { store, m } = await fsx()
    id = await myIdentity()
    if (!alive) return
    // space doc: members, key version, wrapped keys
    stop.push(
      m.onSnapshot(m.doc(store, 'spaces', space.id), async (snap) => {
        if (!snap.exists()) {
          // removed from the space or it was deleted
          await db.transaction('rw', [db.spaces, db.spaceItems], async () => {
            await db.spaceItems.where('sid').equals(space.id).delete()
            await db.spaces.delete(space.id)
          })
          return
        }
        const doc = snap.data()
        const members: SpaceMember[] = Object.entries(doc.members ?? {}).map(([uid, v]) => ({ uid, name: (v as { name: string }).name, role: (v as { role: 'owner' | 'member' }).role }))
        const cur = await db.spaces.get(space.id)
        const patch: Partial<Space> = { members, ownerId: doc.ownerId, name: doc.name, emoji: doc.emoji }
        const mine = doc.wrapped?.[space.myUid] as Wrapped | undefined
        if (mine && id && (!cur?.key || mine.v !== cur.keyVersion)) {
          try {
            patch.key = await unwrap(mine, id)
            patch.keyVersion = mine.v
            patch.published = {} // re-publish everything with the new key
          } catch {
            /* key for another device – wait for a member to re-wrap */
          }
        }
        await db.spaces.update(space.id, patch)
        // deliver the key to members who don't have the current version yet
        const myKey = patch.key ?? cur?.key
        if (myKey && doc.keyVersion === (patch.keyVersion ?? cur?.keyVersion)) {
          const missing = (doc.memberIds as string[]).filter((uid) => doc.wrapped?.[uid]?.v !== doc.keyVersion)
          if (missing.length) {
            const pubs = await m.getDocs(m.collection(store, 'spaces', space.id, 'members'))
            const upd: Record<string, Wrapped> = {}
            for (const p of pubs.docs) if (missing.includes(p.id) && p.get('pub')) upd[`wrapped.${p.id}`] = await wrapFor(myKey, p.get('pub'), doc.keyVersion)
            if (Object.keys(upd).length) await m.updateDoc(m.doc(store, 'spaces', space.id), upd).catch(() => {})
          }
        }
        onChange?.()
      }),
    )
    // everyone's encrypted items → decrypt locally
    stop.push(
      m.onSnapshot(m.collection(store, 'spaces', space.id, 'items'), async (snap) => {
        const s = await db.spaces.get(space.id)
        if (!s?.key) return
        const rows: SpaceItem[] = []
        for (const docu of snap.docs) {
          const x = docu.data()
          if (x.v !== s.keyVersion) continue
          try {
            const data = cleanPayload(await open<SharedPayload>(s.key, { iv: x.iv, ct: x.ct }))
            if (data) rows.push({ key: `${space.id}|${docu.id}`, sid: space.id, iid: docu.id, owner: x.owner, data, updatedAt: x.updatedAt?.toMillis?.() ?? Date.now() })
          } catch {
            /* tampered or old item – ignore */
          }
        }
        await db.transaction('rw', db.spaceItems, async () => {
          await db.spaceItems.where('sid').equals(space.id).delete()
          await db.spaceItems.bulkPut(rows)
        })
        onChange?.()
      }),
    )
  })().catch(() => {})
  return () => {
    alive = false
    stop.forEach((f) => f())
    stop = []
  }
}

export async function updateSharing(space: Space, sharing: Sharing) {
  await db.spaces.update(space.id, { sharing })
}

export async function updateMine(space: Space, mine: Space['mine']) {
  await db.spaces.update(space.id, { mine })
}

/** Removes the old demo space (the demo feature was retired) */
export async function cleanupDemoSpaces() {
  const demos = (await db.spaces.toArray()).filter((s) => s.demo || s.id.startsWith('demo-'))
  for (const s of demos) {
    await db.spaceItems.where('sid').equals(s.id).delete()
    await db.spaces.delete(s.id)
  }
}

export async function myDisplayName() {
  return ((await getSetting<{ name?: string }>('profile', {})).name || 'Me').slice(0, 60)
}

/**
 * Data from other members is untrusted (a member's app could be modified): keep only the expected
 * kinds, real numbers, short texts and real colours (colours end up in CSS).
 */
const KINDS = new Set(['profile', 'sharing', 'tx', 'account', 'ledger', 'goal', 'sbudget', 'sgoal', 'contrib'])
const HEX = /^#[0-9a-f]{3,8}$/i
function cleanValue(v: unknown, key: string, depth = 0): unknown {
  if (depth > 4) return undefined
  if (typeof v === 'string') {
    if (key === 'color') return HEX.test(v) ? v : '#8E8E93'
    return v.slice(0, key === 'note' ? 300 : 120)
  }
  if (typeof v === 'number') return Number.isFinite(v) ? Math.max(-1e12, Math.min(1e12, v)) : 0
  if (typeof v === 'boolean' || v == null) return v
  if (Array.isArray(v)) return v.slice(0, 200).map((x) => cleanValue(x, key, depth + 1))
  if (typeof v === 'object') {
    const o: Record<string, unknown> = {}
    for (const [k, x] of Object.entries(v as Record<string, unknown>).slice(0, 40)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue
      o[k] = cleanValue(x, k, depth + 1)
    }
    return o
  }
  return undefined
}
export function cleanPayload(p: SharedPayload): SharedPayload | null {
  if (!p || typeof p !== 'object' || !KINDS.has((p as { kind?: string }).kind ?? '')) return null
  return cleanValue(p, '') as SharedPayload
}
