#!/usr/bin/env node
/**
 * Manage staff from YOUR PC (works on the free Spark plan, no Cloud Functions needed).
 * Only someone holding the service-account key (you, the owner) can run it.
 *
 *   node scripts/staff.mjs list                                 <key.json>
 *   node scripts/staff.mjs add    staff@x.com "Name" support,errors <key.json>
 *   node scripts/staff.mjs perms  staff@x.com analytics,content     <key.json>
 *   node scripts/staff.mjs remove staff@x.com                        <key.json>
 *
 * Permissions: analytics, users.view, users.manage, support, errors, content
 */
import { cert, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import { readFileSync } from 'node:fs'

const PERMISSIONS = ['analytics', 'users.view', 'users.manage', 'support', 'errors', 'content']
const args = process.argv.slice(2)
const keyPath = args.pop()
const [cmd, email, a, b] = args
const fail = (m) => { console.error('✖ ' + m); process.exit(1) }
if (!cmd || !keyPath?.endsWith('.json')) fail('Usage: see the top of scripts/staff.mjs')

initializeApp({ credential: cert(JSON.parse(readFileSync(keyPath, 'utf8'))) })
const auth = getAuth()
const db = getFirestore()
const perms = (s) => {
  const list = String(s ?? '').split(',').map((x) => x.trim()).filter(Boolean)
  const bad = list.filter((x) => !PERMISSIONS.includes(x))
  if (bad.length) fail(`Unknown permission(s): ${bad.join(', ')}. Allowed: ${PERMISSIONS.join(', ')}`)
  return list
}
const audit = (action, detail) => db.collection('audit').add({ actor: 'cli', action, detail, at: FieldValue.serverTimestamp() })

if (cmd === 'list') {
  const snap = await db.collection('staff').get()
  if (snap.empty) console.log('No staff yet.')
  snap.forEach((d) => console.log(`• ${d.data().email}  [${(d.data().perms ?? []).join(', ')}]`))
  process.exit(0)
}

const mail = String(email ?? '').trim().toLowerCase()
if (!/^\S+@\S+\.\S+$/.test(mail)) fail('Give a valid email.')

if (cmd === 'add') {
  const p = perms(b)
  let user = await auth.getUserByEmail(mail).catch(() => null)
  let link = null
  if (!user) {
    user = await auth.createUser({ email: mail, displayName: a || undefined, emailVerified: false })
    link = await auth.generatePasswordResetLink(mail)
  }
  if (user.customClaims?.role === 'owner') fail('That account is the owner.')
  await auth.setCustomUserClaims(user.uid, { role: 'staff', perms: p })
  await auth.revokeRefreshTokens(user.uid)
  await db.doc(`staff/${user.uid}`).set({ email: mail, name: a || user.displayName || '', perms: p, active: true, addedBy: 'cli', addedAt: FieldValue.serverTimestamp() })
  await audit('staff.add', { email: mail, perms: p })
  console.log(`✔ ${mail} is now staff with: ${p.join(', ') || '(no permissions)'}`)
  if (link) console.log(`\nSend them this one-time link to set their password:\n${link}\n`)
} else if (cmd === 'perms') {
  const p = perms(a)
  const user = await auth.getUserByEmail(mail)
  if (user.customClaims?.role !== 'staff') fail('Not a staff member.')
  await auth.setCustomUserClaims(user.uid, { role: 'staff', perms: p })
  await auth.revokeRefreshTokens(user.uid)
  await db.doc(`staff/${user.uid}`).update({ perms: p })
  await audit('staff.update', { email: mail, perms: p })
  console.log(`✔ Updated ${mail}: ${p.join(', ')}`)
} else if (cmd === 'remove') {
  const user = await auth.getUserByEmail(mail)
  if (user.customClaims?.role === 'owner') fail('The owner cannot be removed.')
  await auth.setCustomUserClaims(user.uid, null)
  await auth.revokeRefreshTokens(user.uid)
  await db.doc(`staff/${user.uid}`).delete()
  await audit('staff.remove', { email: mail })
  console.log(`✔ Removed ${mail} from staff`)
} else fail(`Unknown command "${cmd}"`)
process.exit(0)
