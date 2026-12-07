/**
 * Security-rule tests against the local Firestore emulator.
 * Run:  npm run test:rules   (needs Java 11+ and `npm i -g firebase-tools`)
 */
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { readFileSync } from 'node:fs'
import { serverTimestamp, Timestamp } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'

let env: RulesTestEnvironment
const MFA = { firebase: { sign_in_second_factor: 'totp' } }

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'mony-note-rules-test', firestore: { rules: readFileSync('firestore.rules', 'utf8') } })
})
afterAll(() => env.cleanup())
beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore()
    await db.doc('users/alice').set({ name: 'Alice', email: 'a@x.com', stats: { transactions: 3 } })
    await db.doc('users/bob').set({ name: 'Bob' })
    await db.doc('config/reports').set({ to: 'owner@x.com', weekly: true })
    await db.doc('config/app').set({ minVersion: '1.0.0' })
    await db.doc('system/owner').set({ uid: 'owner' })
    await db.doc('pushTokens/tokA').set({ uid: 'alice', platform: 'web', version: '1', updatedAt: 1 })
    await db.doc('feedback/f1').set({ uid: 'alice', kind: 'idea', message: 'hi', status: 'open', at: 1 })
  })
})

const as = (uid: string | null, claims: Record<string, unknown> = {}) => (uid ? env.authenticatedContext(uid, claims) : env.unauthenticatedContext()).firestore()
const owner = () => as('owner', { role: 'owner', ...MFA })
const staff = (perms: string[], mfa = true) => as('staffer', { role: 'staff', perms, ...(mfa ? MFA : {}) })

describe('users: only their own data', () => {
  it('a user reads their own profile', () => assertSucceeds(as('alice').doc('users/alice').get()))
  it("a user cannot read someone else's profile", () => assertFails(as('bob').doc('users/alice').get()))
  it('a user cannot make themselves disabled/admin', () => assertFails(as('alice').doc('users/alice').set({ name: 'A', role: 'owner' }, { merge: true })))
  it('a user cannot write unknown fields', () => assertFails(as('alice').doc('users/alice').set({ hack: true }, { merge: true })))
  it('encrypted backup is private even from the owner', async () => {
    await assertSucceeds(as('alice').doc('users/alice/vault/meta').set({ v: 1 }))
    await assertFails(owner().doc('users/alice/vault/meta').get())
  })
  it('signed-out visitors read nothing', () => assertFails(as(null).doc('users/alice').get()))
})

describe('admin access needs role + 2-step verification', () => {
  it('owner with 2-step can read users', () => assertSucceeds(owner().doc('users/alice').get()))
  it('owner WITHOUT 2-step cannot', () => assertFails(as('owner', { role: 'owner' }).doc('users/alice').get()))
  it('staff with users.view can read users', () => assertSucceeds(staff(['users.view']).doc('users/alice').get()))
  it('staff without the permission cannot', () => assertFails(staff(['support']).doc('users/alice').get()))
  it('staff without 2-step cannot', () => assertFails(staff(['users.view'], false).doc('users/alice').get()))
  it('a normal user faking a role claim in a doc gets nothing', () => assertFails(as('alice').doc('audit/x').get()))
})

describe('private owner settings & system', () => {
  it('report recipient e-mail is not public', () => assertFails(as(null).doc('config/reports').get()))
  it('staff (even with content permission) cannot change the report recipient', () => assertFails(staff(['content']).doc('config/reports').set({ to: 'evil@x.com' })))
  it('owner can', () => assertSucceeds(owner().doc('config/reports').set({ to: 'me@x.com' }, { merge: true })))
  it('system docs are unreachable for everyone', () => assertFails(owner().doc('system/owner').get()))
  it('public app config is readable by anyone', () => assertSucceeds(as(null).doc('config/app').get()))
})

describe('donations', () => {
  it('donation link must be https', () => assertFails(staff(['content']).doc('config/app').set({ donation: { url: 'http://evil.com' } }, { merge: true })))
  it('javascript: links are rejected', () => assertFails(owner().doc('config/app').set({ donation: { url: 'javascript:alert(1)' } }, { merge: true })))
  it('https link is accepted', () => assertSucceeds(owner().doc('config/app').set({ donation: { url: 'https://buymeacoffee.com/me', enabled: true } }, { merge: true })))
})

describe('shared spaces', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (c) => {
      const db = c.firestore()
      await db.doc('spaces/s1').set({ name: 'Us', emoji: '💑', kind: 'couple', ownerId: 'alice', memberIds: ['alice', 'bob'], members: {}, keyVersion: 1, wrapped: {} })
      await db.doc('spaces/s1/items/i1').set({ owner: 'alice', v: 1, iv: 'x', ct: 'y', updatedAt: 1 })
    })
  })
  it('members can read the space and items', async () => {
    await assertSucceeds(as('bob').doc('spaces/s1').get())
    await assertSucceeds(as('bob').doc('spaces/s1/items/i1').get())
  })
  it('outsiders (even the app owner/admin) cannot', async () => {
    await assertFails(as('eve').doc('spaces/s1/items/i1').get())
    await assertFails(owner().doc('spaces/s1/items/i1').get())
  })
  it('nobody can add themselves as a member directly', () => assertFails(as('eve').doc('spaces/s1').update({ memberIds: ['alice', 'bob', 'eve'] })))
  it('a member cannot make themselves owner', () => assertFails(as('bob').doc('spaces/s1').update({ ownerId: 'bob' })))
  it("a member cannot overwrite someone else's item", () => assertFails(as('bob').doc('spaces/s1/items/i1').set({ owner: 'bob', v: 1, iv: 'a', ct: 'b', updatedAt: 2 })))
  it('a member writes their own encrypted items', () => assertSucceeds(as('bob').doc('spaces/s1/items/i2').set({ owner: 'bob', v: 1, iv: 'a', ct: 'b', updatedAt: 2 })))
  it('items must be ciphertext-only (no extra plaintext fields)', () => assertFails(as('bob').doc('spaces/s1/items/i3').set({ owner: 'bob', v: 1, iv: 'a', ct: 'b', updatedAt: 2, amount: 50 })))
  it('invites cannot be read by apps (server checks them)', async () => {
    await assertSucceeds(as('alice').doc('spaces/s1/invites/0123456789abcdef01234567').set({ by: 'alice', maxUses: 1, uses: 0, expiresAt: new Date(Date.now() + 86400000) }))
    await assertFails(as('alice').doc('spaces/s1/invites/0123456789abcdef01234567').get())
  })
})

describe('abuse protection', () => {
  it('crash reports need sign-in', () => assertFails(as(null).collection('errors').add({ message: 'x', uid: null, platform: 'web', version: '1', at: 1 })))
  it('feedback cannot be created as already resolved', () => assertFails(as('alice').collection('feedback').add({ uid: 'alice', kind: 'idea', message: 'hi', status: 'resolved', platform: 'web', version: '1', at: 1 })))
  it('support staff can only change status/note', () => assertFails(staff(['support']).doc('feedback/f1').update({ message: 'edited' })))
  it("nobody can take over someone else's push token", () => assertFails(as('bob').doc('pushTokens/tokA').set({ uid: 'bob', platform: 'web', version: '1', updatedAt: 2 })))
  it('push tokens are unreadable', () => assertFails(as('alice').doc('pushTokens/tokA').get()))
  it('very long SMS-format patterns are rejected', () =>
    assertFails(owner().doc('parserRules/r1').set({ name: 'x', match: 'x', pattern: 'a'.repeat(301), type: 'expense', active: true })))
})

describe('security audit: verified e-mail, rate limits, anonymous writes', () => {
  const pw = (verified: boolean) => ({ email: 'a@x.com', email_verified: verified, firebase: { sign_in_provider: 'password' } })
  it('an e-mail/password account must verify before storing private data', () =>
    assertFails(as('alice', pw(false)).doc('users/alice/sync/meta').set({ rev: 1 })))
  it('a verified account can', () => assertSucceeds(as('alice', pw(true)).doc('users/alice/sync/meta').set({ rev: 1 })))
  it('a Google sign-in counts as verified', () =>
    assertSucceeds(as('alice', { email_verified: true, firebase: { sign_in_provider: 'google.com' } }).doc('users/alice/sync/meta').set({ rev: 1 })))
  it("nobody can read someone else's synced data", () => assertFails(as('bob', pw(true)).doc('users/alice/sync/key').get()))
  it('an unverified owner can still delete their own data (Delete account)', () =>
    assertSucceeds(as('alice', pw(false)).doc('users/alice/sync/meta').delete()))
  it('…but cannot read it before verifying', () => assertFails(as('alice', pw(false)).doc('users/alice/sync/key').get()))
  it("nobody can delete someone else's data", () => assertFails(as('bob', pw(true)).doc('users/alice/sync/meta').delete()))
  it('signed-out visitors cannot delete anything', () => assertFails(as(null).doc('users/alice/sync/meta').delete()))

  const minute = () => Math.floor(Date.now() / 60000)
  const report = { message: 'x', uid: 'alice', platform: 'web', version: '1', at: serverTimestamp() }
  it('crash reports: one per minute per user (id = uid_minute)', async () => {
    await assertSucceeds(as('alice').doc(`errors/alice_${minute()}`).set(report))
    await assertFails(as('alice').doc(`errors/alice_${minute()}`).set(report)) // same minute again
  })
  it('crash reports with a random id are refused', () => assertFails(as('alice').doc('errors/random').set(report)))
  it("crash reports can't use someone else's id", () => assertFails(as('alice').doc(`errors/bob_${minute()}`).set({ ...report, uid: 'alice' })))
  it('feedback ids far from now are refused', () =>
    assertFails(as('alice').doc(`feedback/alice_${minute() - 100}`).set({ uid: 'alice', kind: 'idea', message: 'hi', status: 'open', rating: null, platform: 'web', version: '1', at: serverTimestamp() })))
  it('feedback ratings must be 1–5', () =>
    assertFails(as('alice').doc(`feedback/alice_${minute()}`).set({ uid: 'alice', kind: 'idea', message: 'hi', status: 'open', rating: 99, platform: 'web', version: '1', at: serverTimestamp() })))
  it('signed-out visitors cannot write donation clicks (quota abuse)', () =>
    assertFails(as(null).collection('donationClicks').add({ at: serverTimestamp(), platform: 'web', source: 'menu' })))
})

describe('free trial & Pro', () => {
  const past = () => Timestamp.fromMillis(Date.now() - 86400000)
  it('the app can write the trial start once', () => assertSucceeds(as('bob').doc('users/bob').set({ trialStart: past() }, { merge: true })))
  it('…but never move it later (no trial reset)', async () => {
    await assertSucceeds(as('bob').doc('users/bob').set({ trialStart: past() }, { merge: true }))
    await assertFails(as('bob').doc('users/bob').set({ trialStart: Timestamp.fromMillis(Date.now() - 1000) }, { merge: true }))
  })
  it('a trial start in the future is refused', () => assertFails(as('alice').doc('users/alice').set({ trialStart: Timestamp.fromMillis(Date.now() + 864e7) }, { merge: true })))
  it('users read their own Pro status', () => assertSucceeds(as('alice').doc('entitlements/alice').get()))
  it("…but not someone else's", () => assertFails(as('bob').doc('entitlements/alice').get()))
  it('nobody can give themselves Pro', () => assertFails(as('alice').doc('entitlements/alice').set({ lifetime: true })))
  it('the owner (with 2-step) can grant Pro', () => assertSucceeds(owner().doc('entitlements/alice').set({ lifetime: true })))
  it('staff without users.edit cannot', () => assertFails(staff(['content']).doc('entitlements/alice').set({ lifetime: true })))
  it('plan settings are owner-only', () => assertFails(staff(['content']).doc('config/app').set({ plan: { price: '$0' } }, { merge: true })))
  it('the payment link must be https', () => assertFails(owner().doc('config/app').set({ plan: { checkoutUrl: 'http://pay.evil.com' } }, { merge: true })))
  it('the owner can save plan settings', () => assertSucceeds(owner().doc('config/app').set({ plan: { checkoutUrl: 'https://buy.stripe.com/x', price: '$1' } }, { merge: true })))
})
