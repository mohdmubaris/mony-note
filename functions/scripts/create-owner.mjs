#!/usr/bin/env node
/**
 * ONE-TIME: makes YOU the single owner (super-admin) of Money Note.
 *
 * Run on your own computer only:
 *   cd functions
 *   npm install
 *   node scripts/create-owner.mjs you@example.com C:\path\to\service-account.json
 *
 * - The service-account key is downloaded from Firebase console → Project settings → Service accounts.
 *   Keep it private, never commit it, never put it in any app. Delete it after running this if you like.
 * - Refuses to run if an owner already exists (only ONE owner is allowed).
 * - To hand ownership to another email later: add --transfer
 */
import { cert, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import { readFileSync } from 'node:fs'

const [email, keyPath, flag] = process.argv.slice(2)
if (!email || !keyPath) {
  console.error('Usage: node scripts/create-owner.mjs <your-email> <service-account.json> [--transfer]')
  process.exit(1)
}

const sa = JSON.parse(readFileSync(keyPath, 'utf8'))
const credential = cert(sa)
initializeApp({ credential })
const auth = getAuth()
const db = getFirestore()

// Make sure authenticator-app 2-step verification (TOTP) is enabled for the project,
// because every admin must use it (the admin dashboard enforces this on first sign-in).
try {
  const { access_token } = await credential.getAccessToken()
  const r = await fetch(`https://identitytoolkit.googleapis.com/admin/v2/projects/${sa.project_id}/config?updateMask=mfa`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ mfa: { state: 'ENABLED', providerConfigs: [{ state: 'ENABLED', totpProviderConfig: { adjacentIntervals: 5 } }] } }),
  })
  if (r.ok) console.log('• 2-step verification (authenticator apps) enabled for the project')
  else console.warn('! Could not enable 2-step verification automatically:', (await r.json())?.error?.message, '\n  Enable it in Firebase console → Authentication → Settings → Multi-factor (needs Identity Platform).')
} catch (e) {
  console.warn('! Could not enable 2-step verification automatically:', e.message)
}

const lockRef = db.doc('system/owner')
const lock = await lockRef.get()
if (lock.exists && flag !== '--transfer') {
  console.error(`✖ An owner already exists (${lock.data().email}). Only one owner is allowed.`)
  console.error('  To move ownership to a new email, run again with --transfer.')
  process.exit(2)
}

let user = await auth.getUserByEmail(email).catch(() => null)
let link = null
if (!user) {
  user = await auth.createUser({ email, emailVerified: false })
  link = await auth.generatePasswordResetLink(email)
}

if (lock.exists && flag === '--transfer') {
  const old = lock.data().uid
  if (old && old !== user.uid) {
    await auth.setCustomUserClaims(old, null)
    await auth.revokeRefreshTokens(old)
    console.log(`• Removed owner role from ${lock.data().email}`)
  }
}

await auth.setCustomUserClaims(user.uid, { role: 'owner' })
await auth.revokeRefreshTokens(user.uid)
await lockRef.set({ uid: user.uid, email, at: FieldValue.serverTimestamp() })
await db.collection('audit').add({ actor: 'cli', action: flag ? 'owner.transfer' : 'owner.create', detail: { email }, at: FieldValue.serverTimestamp() })

console.log(`✔ ${email} is now the OWNER of Money Note.`)
if (link) console.log(`\nSet your password with this one-time link:\n${link}\n`)
console.log('Next: sign in at your admin site, then turn on 2-step verification (MFA) for this account.')
process.exit(0)
