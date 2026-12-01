/**
 * Money Note – Cloud Functions (server side, Admin SDK).
 * These are the ONLY places where staff roles can be granted or removed.
 * Every call re-checks the caller's role on the server; the apps cannot fake it.
 */
import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore'
import { getMessaging } from 'firebase-admin/messaging'
import { onDocumentWrittenWithAuthContext } from 'firebase-functions/v2/firestore'
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https'
import { onSchedule } from 'firebase-functions/v2/scheduler'
import { getSecretValue, INTEGRATIONS_KEY } from './integrations.js'

initializeApp()
const auth = getAuth()
const db = getFirestore()

export const PERMISSIONS = ['analytics', 'users.view', 'users.manage', 'support', 'errors', 'content'] as const
type Perm = (typeof PERMISSIONS)[number]

// Feature flags live in functions/.env (see functions/.env.example)
//   ENFORCE_APP_CHECK=true    → once App Check is set up in the apps
//   REQUIRE_ADMIN_MFA=false   → ONLY for first setup; 2-step verification is required by default
const ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === 'true'
const REQUIRE_ADMIN_MFA = process.env.REQUIRE_ADMIN_MFA !== 'false'

export { getIntegrations, setAuthorizedDomains, setAuthProvider, setSecret, setTotpMfa } from './integrations.js'
export { joinSpace, leaveSpace, removeSpaceMember } from './spaces.js'

// only our own sites and apps may call these functions (callables also require a Firebase ID token)
export const ALLOWED_ORIGINS = ['https://mony-note.web.app', 'https://mony-note.firebaseapp.com', 'https://mony-note-admin-fra2o.web.app', 'https://mony-note-admin-fra2o.firebaseapp.com', 'capacitor://localhost', 'https://localhost', 'app://mony']
const opts = { region: 'asia-south1', cors: ALLOWED_ORIGINS }
const userOpts = { ...opts, enforceAppCheck: ENFORCE_APP_CHECK }

function mfaOk(req: CallableRequest) {
  if (!REQUIRE_ADMIN_MFA) return true
  return !!(req.auth?.token.firebase as { sign_in_second_factor?: string } | undefined)?.sign_in_second_factor
}

function requireOwner(req: CallableRequest) {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  if (req.auth.token.role !== 'owner') throw new HttpsError('permission-denied', 'Only the owner can do this.')
  if (!mfaOk(req)) throw new HttpsError('permission-denied', 'Sign in with 2-step verification first.')
  return req.auth.uid
}

function requirePerm(req: CallableRequest, p: Perm) {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  if (!mfaOk(req)) throw new HttpsError('permission-denied', 'Sign in with 2-step verification first.')
  const t = req.auth.token
  if (t.role === 'owner') return req.auth.uid
  if (t.role === 'staff' && Array.isArray(t.perms) && t.perms.includes(p)) return req.auth.uid
  throw new HttpsError('permission-denied', 'You do not have permission for this.')
}

async function audit(actor: string, action: string, detail: Record<string, unknown>) {
  await db.collection('audit').add({ actor, action, detail, at: FieldValue.serverTimestamp() })
}

function cleanPerms(p: unknown): Perm[] {
  if (!Array.isArray(p)) return []
  return p.filter((x): x is Perm => (PERMISSIONS as readonly string[]).includes(x))
}

/** Owner adds a staff member by email (creates the login if needed and returns a set-password link). */
export const addStaff = onCall(opts, async (req) => {
  const owner = requireOwner(req)
  const email = String(req.data?.email ?? '').trim().toLowerCase()
  const name = String(req.data?.name ?? '').trim().slice(0, 80)
  const perms = cleanPerms(req.data?.perms)
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new HttpsError('invalid-argument', 'Invalid email.')

  let user = await auth.getUserByEmail(email).catch(() => null)
  let setupLink: string | null = null
  if (!user) {
    user = await auth.createUser({ email, displayName: name || undefined, emailVerified: false })
    setupLink = await auth.generatePasswordResetLink(email)
  }
  if (user.customClaims?.role === 'owner') throw new HttpsError('failed-precondition', 'That account is the owner.')

  await auth.setCustomUserClaims(user.uid, { role: 'staff', perms })
  await auth.revokeRefreshTokens(user.uid) // forces fresh token with new claims
  await db.doc(`staff/${user.uid}`).set({ email, name: name || user.displayName || '', perms, active: true, addedBy: owner, addedAt: FieldValue.serverTimestamp() })
  await audit(owner, 'staff.add', { email, perms })
  return { uid: user.uid, setupLink }
})

export const updateStaff = onCall(opts, async (req) => {
  const owner = requireOwner(req)
  const uid = String(req.data?.uid ?? '')
  const perms = cleanPerms(req.data?.perms)
  const user = await auth.getUser(uid)
  if (user.customClaims?.role !== 'staff') throw new HttpsError('failed-precondition', 'Not a staff member.')
  await auth.setCustomUserClaims(uid, { role: 'staff', perms })
  await auth.revokeRefreshTokens(uid)
  await db.doc(`staff/${uid}`).update({ perms })
  await audit(owner, 'staff.update', { uid, email: user.email, perms })
  return { ok: true }
})

export const removeStaff = onCall(opts, async (req) => {
  const owner = requireOwner(req)
  const uid = String(req.data?.uid ?? '')
  const user = await auth.getUser(uid)
  if (user.customClaims?.role === 'owner') throw new HttpsError('failed-precondition', 'The owner cannot be removed.')
  await auth.setCustomUserClaims(uid, null)
  await auth.revokeRefreshTokens(uid)
  await db.doc(`staff/${uid}`).delete()
  await audit(owner, 'staff.remove', { uid, email: user.email })
  return { ok: true }
})

/** Disable / enable a normal user's account (e.g. abuse). Owner or staff with users.manage. */
export const setUserDisabled = onCall(opts, async (req) => {
  const actor = requirePerm(req, 'users.manage')
  const uid = String(req.data?.uid ?? '')
  const disabled = !!req.data?.disabled
  const user = await auth.getUser(uid)
  if (user.customClaims?.role) throw new HttpsError('failed-precondition', 'Staff and owner accounts are managed in Staff.')
  await auth.updateUser(uid, { disabled })
  if (disabled) await auth.revokeRefreshTokens(uid)
  await db.doc(`users/${uid}`).set({ disabled }, { merge: true })
  await audit(actor, disabled ? 'user.disable' : 'user.enable', { uid, email: user.email })
  return { ok: true }
})

// ───────────────────────── Push notifications ─────────────────────────
/**
 * Send a push to all users or a segment.
 * segment: { platform?: string, inactiveDays?: number }
 */
export const sendPush = onCall(opts, async (req) => {
  const actor = requirePerm(req, 'content')
  const title = String(req.data?.title ?? '').slice(0, 80)
  const body = String(req.data?.body ?? '').slice(0, 240)
  const seg = (req.data?.segment ?? {}) as { platform?: string; inactiveDays?: number }
  if (!title || !body) throw new HttpsError('invalid-argument', 'Title and message are required.')

  // pick target users
  let uids: Set<string> | null = null
  if (seg.inactiveDays) {
    let q: FirebaseFirestore.Query = db.collection('users')
    if (seg.inactiveDays) q = q.where('lastActiveAt', '<', Timestamp.fromMillis(Date.now() - seg.inactiveDays * 86400000))
    const s = await q.select().get()
    uids = new Set(s.docs.map((d) => d.id))
  }
  let tq: FirebaseFirestore.Query = db.collection('pushTokens')
  if (seg.platform) tq = tq.where('platform', '==', seg.platform)
  const tokens = (await tq.get()).docs.filter((d) => !uids || uids.has(d.get('uid'))).map((d) => d.id)

  let sent = 0
  let failed = 0
  for (let i = 0; i < tokens.length; i += 500) {
    const batch = tokens.slice(i, i + 500)
    const r = await getMessaging().sendEachForMulticast({ tokens: batch, notification: { title, body }, webpush: { fcmOptions: { link: '/' } } })
    sent += r.successCount
    failed += r.failureCount
    // remove dead tokens
    await Promise.all(
      r.responses.map((x, j) =>
        !x.success && /registration-token-not-registered|invalid-argument/.test(x.error?.code ?? '') ? db.doc(`pushTokens/${batch[j]}`).delete() : null,
      ),
    )
  }
  await db.collection('campaigns').add({ title, body, segment: seg, targeted: tokens.length, sent, failed, by: actor, at: FieldValue.serverTimestamp() })
  await audit(actor, 'push.send', { title, targeted: tokens.length })
  return { targeted: tokens.length, sent, failed }
})

// ───────────────────────── Weekly report e-mail ─────────────────────────
/**
 * Uses the official "Trigger Email from Firestore" extension (install it once, with your SMTP / SendGrid).
 * Writing a doc to /mail sends the e-mail.
 */
async function buildReport() {
  const now = Date.now()
  const week = Timestamp.fromMillis(now - 7 * 86400000)
  const users = db.collection('users')
  const [total, newW, activeW, errorsW, ticketsOpen, donW] = await Promise.all([
    users.count().get(),
    users.where('createdAt', '>=', week).count().get(),
    users.where('lastActiveAt', '>=', week).count().get(),
    db.collection('errors').where('at', '>=', week).count().get(),
    db.collection('feedback').where('status', '==', 'open').count().get(),
    db.collection('donationClicks').where('at', '>=', week).count().get(),
  ])
  const ratings = (await db.collection('feedback').where('at', '>=', week).get()).docs.map((d) => d.get('rating')).filter((r) => typeof r === 'number')
  const n = (x: { data: () => { count: number } }) => x.data().count
  return {
    total: n(total),
    newUsers: n(newW),
    active: n(activeW),
    errors: n(errorsW),
    openTickets: n(ticketsOpen),
    avgRating: ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null,
    donationTaps: n(donW),
  }
}

async function mailReport(to: string) {
  const r = await buildReport()
  const row = (k: string, v: string | number) => `<tr><td style="padding:8px 16px;color:#666">${k}</td><td style="padding:8px 16px;font-weight:700">${v}</td></tr>`
  await db.collection('mail').add({
    to,
    message: {
      subject: `Money Note weekly: ${r.active} active · ${r.newUsers} new users`,
      html: `<div style="font-family:system-ui,sans-serif"><h2>Money Note — last 7 days</h2><table>${row('Total users', r.total)}${row('New users', r.newUsers)}${row('Active users', r.active)}${row('Errors', r.errors)}${row('Open tickets', r.openTickets)}${row('Avg rating', r.avgRating ? r.avgRating.toFixed(1) + ' ★' : '—')}${row('Donate taps', r.donationTaps)}</table></div>`,
    },
  })
  return r
}

async function ownerEmail() {
  const s = await db.doc('system/owner').get()
  const cfg = await db.doc('config/reports').get()
  return (cfg.get('to') as string) || (s.get('email') as string)
}

export const weeklyReport = onSchedule({ region: 'asia-south1', schedule: 'every monday 08:00', timeZone: 'Asia/Dubai' }, async () => {
  const cfg = await db.doc('config/reports').get()
  if (cfg.exists && cfg.get('weekly') === false) return
  const to = await ownerEmail()
  if (to) await mailReport(to)
})

export const sendReportNow = onCall(opts, async (req) => {
  requireOwner(req)
  const to = await ownerEmail()
  if (!to) throw new HttpsError('failed-precondition', 'No owner e-mail found.')
  return mailReport(to)
})

// ───────────────────────── Privacy: delete my account & cloud data ─────────────────────────
async function deleteCollection(path: string) {
  const s = await db.collection(path).limit(400).get()
  if (s.empty) return
  const b = db.batch()
  s.docs.forEach((d) => b.delete(d.ref))
  await b.commit()
  if (s.size === 400) await deleteCollection(path)
}

export const deleteMyData = onCall(userOpts, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  const uid = req.auth.uid
  if (req.auth.token.role === 'owner') throw new HttpsError('failed-precondition', 'Transfer ownership before deleting the owner account.')
  await deleteCollection(`users/${uid}/vault`)
  await db.doc(`users/${uid}`).delete()
  const toks = await db.collection('pushTokens').where('uid', '==', uid).get()
  await Promise.all(toks.docs.map((d) => d.ref.delete()))
  const fb = await db.collection('feedback').where('uid', '==', uid).get()
  await Promise.all(fb.docs.map((d) => d.ref.update({ uid: 'deleted', message: '[deleted by user]' })))
  // keep a minimal compliance record (no personal data)
  await db.collection('privacyRequests').add({ uid: 'deleted', type: 'delete', status: 'done', at: FieldValue.serverTimestamp(), doneAt: FieldValue.serverTimestamp() })
  if (req.auth.token.role === 'staff') await db.doc(`staff/${uid}`).delete()
  await auth.deleteUser(uid)
  return { ok: true }
})

// ───────────────────────── Exchange rates (server-side, private) ─────────────────────────
/** Phones read /config/fx instead of calling a third-party API (no user IP or currency leaks out). */
export const refreshFx = onSchedule({ region: 'asia-south1', schedule: 'every 6 hours', secrets: [INTEGRATIONS_KEY] }, async () => {
  const k = await getSecretValue('fxApiKey').catch(() => null)
  const url = k ? `https://v6.exchangerate-api.com/v6/${encodeURIComponent(k)}/latest/USD` : 'https://open.er-api.com/v6/latest/USD'
  const r = await fetch(url)
  const j = (await r.json()) as { result?: string; rates?: Record<string, number>; conversion_rates?: Record<string, number> }
  const rates = j.conversion_rates ?? j.rates
  if (j.result === 'success' && rates) await db.doc('config/fx').set({ base: 'USD', rates, at: FieldValue.serverTimestamp(), provider: k ? 'exchangerate-api' : 'open-er-api' })
})

// ───────────────────────── Automatic audit of admin content changes ─────────────────────────
export const auditConfig = onDocumentWrittenWithAuthContext({ document: 'config/{doc}', region: 'asia-south1' }, async (e) => {
  if (e.params.doc === 'fx') return
  await audit(e.authId ?? 'server', 'config.change', { doc: e.params.doc })
})
export const auditParserRules = onDocumentWrittenWithAuthContext({ document: 'parserRules/{id}', region: 'asia-south1' }, async (e) => {
  await audit(e.authId ?? 'server', e.data?.after.exists ? 'sms-format.save' : 'sms-format.delete', { id: e.params.id, name: e.data?.after.get('name') ?? e.data?.before.get('name') ?? null })
})

/** Owner-only: list audit entries is done via Firestore rules; this returns quick auth totals. */
export const authTotals = onCall(opts, async (req) => {
  requirePerm(req, 'analytics')
  let total = 0
  let disabled = 0
  const providers: Record<string, number> = {}
  let page: string | undefined
  do {
    const r = await auth.listUsers(1000, page)
    for (const u of r.users) {
      if (u.customClaims?.role) continue
      total++
      if (u.disabled) disabled++
      const p = u.providerData[0]?.providerId ?? 'password'
      providers[p] = (providers[p] ?? 0) + 1
    }
    page = r.pageToken
  } while (page)
  return { total, disabled, providers }
})
