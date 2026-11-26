/**
 * Shared spaces — membership is changed ONLY here (server), never directly by apps.
 * The server never sees shared money data: items are end-to-end encrypted by the apps.
 */
import { FieldValue, getFirestore, type DocumentReference } from 'firebase-admin/firestore'
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https'

const db = () => getFirestore()
const opts = { region: 'asia-south1', cors: ['https://mony-note.web.app', 'https://mony-note.firebaseapp.com', 'https://mony-note-admin-fra2o.web.app', 'https://mony-note-admin-fra2o.firebaseapp.com', 'capacitor://localhost', 'https://localhost', 'app://mony'], enforceAppCheck: process.env.ENFORCE_APP_CHECK === 'true' }
const MAX_MEMBERS = 20

function uidOf(req: CallableRequest) {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  return req.auth.uid
}
const str = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max)

export const joinSpace = onCall(opts, async (req) => {
  const uid = uidOf(req)
  const sid = str(req.data?.sid, 40)
  const token = str(req.data?.token, 80)
  const name = str(req.data?.name, 60) || 'Member'
  if (!/^[A-Za-z0-9]{10,40}$/.test(sid) || !/^[a-f0-9]{24,80}$/.test(token)) throw new HttpsError('invalid-argument', 'This invite link is not valid.')
  const spaceRef = db().doc(`spaces/${sid}`)
  const invRef = spaceRef.collection('invites').doc(token)
  return db().runTransaction(async (t) => {
    const [space, inv] = await Promise.all([t.get(spaceRef), t.get(invRef)])
    if (!space.exists || !inv.exists) throw new HttpsError('not-found', 'This invite link is not valid or was already used.')
    if (inv.get('expiresAt').toMillis() < Date.now()) throw new HttpsError('deadline-exceeded', 'This invite has expired. Ask for a new one.')
    if (inv.get('uses') >= inv.get('maxUses')) throw new HttpsError('resource-exhausted', 'This invite was already used. Ask for a new one.')
    const members: string[] = space.get('memberIds') ?? []
    if (!members.includes(uid)) {
      if (members.length >= MAX_MEMBERS) throw new HttpsError('resource-exhausted', 'This space is full.')
      t.update(spaceRef, { memberIds: FieldValue.arrayUnion(uid), [`members.${uid}`]: { name, role: 'member' } })
    }
    if (inv.get('uses') + 1 >= inv.get('maxUses')) t.delete(invRef)
    else t.update(invRef, { uses: FieldValue.increment(1) })
    return { name: space.get('name'), emoji: space.get('emoji'), kind: space.get('kind'), ownerId: space.get('ownerId') }
  })
})

async function dropMember(spaceRef: DocumentReference, uid: string) {
  const items = await spaceRef.collection('items').where('owner', '==', uid).get()
  const batch = db().batch()
  items.docs.forEach((d) => batch.delete(d.ref))
  batch.delete(spaceRef.collection('members').doc(uid))
  batch.update(spaceRef, { memberIds: FieldValue.arrayRemove(uid), [`members.${uid}`]: FieldValue.delete(), [`wrapped.${uid}`]: FieldValue.delete() })
  await batch.commit()
}

export const leaveSpace = onCall(opts, async (req) => {
  const uid = uidOf(req)
  const spaceRef = db().doc(`spaces/${str(req.data?.sid, 40)}`)
  const s = await spaceRef.get()
  if (!s.exists || !(s.get('memberIds') ?? []).includes(uid)) return { ok: true }
  const others = (s.get('memberIds') as string[]).filter((m) => m !== uid)
  if (!others.length) {
    await db().recursiveDelete(spaceRef) // last one out deletes the space completely
    return { ok: true, deleted: true }
  }
  if (s.get('ownerId') === uid) await spaceRef.update({ ownerId: others[0], [`members.${others[0]}.role`]: 'owner' }) // hand over ownership
  await dropMember(spaceRef, uid)
  return { ok: true }
})

export const removeSpaceMember = onCall(opts, async (req) => {
  const uid = uidOf(req)
  const target = str(req.data?.uid, 128)
  const spaceRef = db().doc(`spaces/${str(req.data?.sid, 40)}`)
  const s = await spaceRef.get()
  if (!s.exists) throw new HttpsError('not-found', 'Space not found.')
  if (s.get('ownerId') !== uid) throw new HttpsError('permission-denied', 'Only the space owner can remove members.')
  if (target === uid) throw new HttpsError('invalid-argument', 'Use “Leave space” instead.')
  await dropMember(spaceRef, target)
  return { ok: true }
})
