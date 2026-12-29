/**
 * Integrations managed from the admin dashboard (owner only, 2-step verified).
 *
 *  • Sign-in providers (Email, Google, Apple, Facebook) → configured directly in Firebase Auth
 *    through the Identity Toolkit Admin API. Provider secrets go straight to Google and are
 *    never stored by us; we keep only "is set" + last 4 characters.
 *  • Other API secrets (e.g. FX provider key) → AES-256-GCM encrypted with
 *    INTEGRATIONS_KEY (Cloud Secret Manager) and stored in /system (unreadable by any app).
 *    Values are write-only: the dashboard can replace them but never read them back.
 *  • Public IDs (enabled sign-in methods, VAPID push key) → /config/public.
 */
import { applicationDefault } from 'firebase-admin/app'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import { defineSecret } from 'firebase-functions/params'
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

export const INTEGRATIONS_KEY = defineSecret('INTEGRATIONS_KEY')
const db = () => getFirestore()
const REQUIRE_MFA = process.env.REQUIRE_ADMIN_MFA !== 'false'
const opts = { region: 'asia-south1', cors: ['https://mony-note-admin-fra2o.web.app', 'https://mony-note-admin-fra2o.firebaseapp.com'], secrets: [INTEGRATIONS_KEY] }

function owner(req: CallableRequest) {
  if (!req.auth || req.auth.token.role !== 'owner') throw new HttpsError('permission-denied', 'Only the owner can manage integrations.')
  const second = (req.auth.token.firebase as { sign_in_second_factor?: string } | undefined)?.sign_in_second_factor
  if (REQUIRE_MFA && !second) throw new HttpsError('permission-denied', 'Sign in with 2-step verification first.')
  return req.auth.uid
}
async function audit(actor: string, action: string, detail: Record<string, unknown>) {
  await db().collection('audit').add({ actor, action, detail, at: FieldValue.serverTimestamp() })
}

// ───────── encrypted secret store ─────────
export const SECRET_NAMES = ['fxApiKey'] as const
type SecretName = (typeof SECRET_NAMES)[number]

function key() {
  const k = Buffer.from(INTEGRATIONS_KEY.value(), 'base64')
  if (k.length !== 32) throw new HttpsError('failed-precondition', 'INTEGRATIONS_KEY must be 32 random bytes (base64).')
  return k
}
function seal(plain: string) {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key(), iv)
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()])
  return { iv: iv.toString('base64'), ct: ct.toString('base64'), tag: c.getAuthTag().toString('base64') }
}
function open(s: { iv: string; ct: string; tag: string }) {
  const d = createDecipheriv('aes-256-gcm', key(), Buffer.from(s.iv, 'base64'), { authTagLength: 16 })
  d.setAuthTag(Buffer.from(s.tag, 'base64'))
  return Buffer.concat([d.update(Buffer.from(s.ct, 'base64')), d.final()]).toString('utf8')
}
/** Server-side only: read a decrypted secret (null if not set) */
export async function getSecretValue(name: SecretName): Promise<string | null> {
  const s = (await db().doc('system/integrations').get()).get(`secrets.${name}`)
  return s?.ct ? open(s) : null
}

// ───────── Identity Toolkit (Firebase Auth config) ─────────
const PROJECT = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || ''
const IDT = `https://identitytoolkit.googleapis.com/admin/v2/projects/${PROJECT}`
async function idt(path: string, init: RequestInit = {}) {
  const token = (await applicationDefault().getAccessToken()).access_token
  const r = await fetch(IDT + path, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) } })
  if (r.status === 404) return null
  const j = await r.json()
  if (!r.ok) throw new HttpsError('internal', j?.error?.message ?? 'Firebase Auth configuration failed')
  return j
}
const IDP: Record<string, string> = { google: 'google.com', facebook: 'facebook.com', apple: 'apple.com' }
const last4 = (s?: string) => (s ? s.slice(-4) : null)

export const getIntegrations = onCall(opts, async (req) => {
  owner(req)
  const [cfg, ...idps] = await Promise.all([idt('/config'), ...Object.values(IDP).map((id) => idt(`/defaultSupportedIdpConfigs/${id}`))])
  const sys = (await db().doc('system/integrations').get()).data() ?? {}
  const pub = (await db().doc('config/public').get()).data() ?? {}
  const prov = (i: number) => idps[i] as { enabled?: boolean; clientId?: string; appleSignInConfig?: { bundleIds?: string[]; codeFlowConfig?: { teamId?: string; keyId?: string } } } | null
  return {
    providers: {
      email: { enabled: !!cfg?.signIn?.email?.enabled },
      google: { enabled: !!prov(0)?.enabled, clientId: prov(0)?.clientId ?? '', secretSet: !!sys.providers?.google?.last4, last4: sys.providers?.google?.last4 ?? null },
      facebook: { enabled: !!prov(1)?.enabled, clientId: prov(1)?.clientId ?? '', secretSet: !!sys.providers?.facebook?.last4, last4: sys.providers?.facebook?.last4 ?? null },
      apple: {
        enabled: !!prov(2)?.enabled,
        clientId: prov(2)?.clientId ?? '',
        teamId: prov(2)?.appleSignInConfig?.codeFlowConfig?.teamId ?? '',
        keyId: prov(2)?.appleSignInConfig?.codeFlowConfig?.keyId ?? '',
        bundleId: prov(2)?.appleSignInConfig?.bundleIds?.[0] ?? '',
        secretSet: !!sys.providers?.apple?.last4,
        last4: sys.providers?.apple?.last4 ?? null,
      },
    },
    authorizedDomains: (cfg?.authorizedDomains as string[]) ?? [],
    totpMfa: cfg?.mfa?.state === 'ENABLED',
    secrets: Object.fromEntries(SECRET_NAMES.map((n) => [n, { set: !!sys.secrets?.[n]?.ct, last4: sys.secrets?.[n]?.last4 ?? null, updatedAt: sys.secrets?.[n]?.updatedAt?.toMillis?.() ?? null }])),
    publicConfig: pub,
  }
})

export const setAuthProvider = onCall(opts, async (req) => {
  const actor = owner(req)
  const p = String(req.data?.provider ?? '')
  const enabled = !!req.data?.enabled
  if (p === 'email') {
    await idt('/config?updateMask=signIn.email.enabled,signIn.email.passwordRequired', { method: 'PATCH', body: JSON.stringify({ signIn: { email: { enabled, passwordRequired: true } } }) })
  } else if (IDP[p]) {
    const id = IDP[p]
    const clientId = String(req.data?.clientId ?? '').trim().slice(0, 300)
    const secret = String(req.data?.clientSecret ?? '').trim()
    const body: Record<string, unknown> = { enabled }
    const mask = ['enabled']
    if (clientId) (body.clientId = clientId), mask.push('clientId')
    if (p !== 'apple' && secret) (body.clientSecret = secret), mask.push('clientSecret')
    if (p === 'apple') {
      const a = req.data?.apple ?? {}
      const cfg: Record<string, unknown> = {}
      if (a.bundleId) cfg.bundleIds = [String(a.bundleId).slice(0, 200)]
      if (a.teamId || a.keyId || secret) cfg.codeFlowConfig = { teamId: String(a.teamId ?? ''), keyId: String(a.keyId ?? ''), ...(secret ? { privateKey: secret } : {}) }
      if (Object.keys(cfg).length) (body.appleSignInConfig = cfg), mask.push('appleSignInConfig')
    }
    const exists = await idt(`/defaultSupportedIdpConfigs/${id}`)
    if (exists) await idt(`/defaultSupportedIdpConfigs/${id}?updateMask=${mask.join(',')}`, { method: 'PATCH', body: JSON.stringify(body) })
    else {
      if (enabled && !clientId) throw new HttpsError('invalid-argument', 'Client / App ID is required.')
      await idt(`/defaultSupportedIdpConfigs?idpId=${id}`, { method: 'POST', body: JSON.stringify(body) })
    }
    if (secret) await db().doc('system/integrations').set({ providers: { [p]: { last4: last4(secret), updatedAt: FieldValue.serverTimestamp() } } }, { merge: true })
  } else throw new HttpsError('invalid-argument', 'Unknown provider')

  // apps read this to show only enabled login buttons
  await db().doc('config/public').set({ auth: { [p]: enabled } }, { merge: true })
  await audit(actor, 'integration.auth', { provider: p, enabled, secretChanged: !!req.data?.clientSecret })
  return { ok: true }
})

export const setAuthorizedDomains = onCall(opts, async (req) => {
  const actor = owner(req)
  const list = (Array.isArray(req.data?.domains) ? req.data.domains : [])
    .map((d: unknown) => String(d).trim().toLowerCase())
    .filter((d: string) => /^(localhost|[a-z0-9-]+(\.[a-z0-9-]+)+)$/.test(d))
    .slice(0, 50)
  await idt('/config?updateMask=authorizedDomains', { method: 'PATCH', body: JSON.stringify({ authorizedDomains: list }) })
  await audit(actor, 'integration.domains', { domains: list })
  return { ok: true }
})

export const setTotpMfa = onCall(opts, async (req) => {
  const actor = owner(req)
  const on = !!req.data?.enabled
  await idt('/config?updateMask=mfa', {
    method: 'PATCH',
    body: JSON.stringify({ mfa: on ? { state: 'ENABLED', providerConfigs: [{ state: 'ENABLED', totpProviderConfig: { adjacentIntervals: 5 } }] } : { state: 'DISABLED' } }),
  })
  await audit(actor, 'integration.mfa', { enabled: on })
  return { ok: true }
})

export const setSecret = onCall(opts, async (req) => {
  const actor = owner(req)
  const name = String(req.data?.name ?? '') as SecretName
  if (!SECRET_NAMES.includes(name)) throw new HttpsError('invalid-argument', 'Unknown secret')
  const value = String(req.data?.value ?? '').trim()
  if (!value) {
    await db().doc('system/integrations').set({ secrets: { [name]: FieldValue.delete() } }, { merge: true })
    await audit(actor, 'integration.secret.clear', { name })
    return { ok: true }
  }
  if (value.length > 4000) throw new HttpsError('invalid-argument', 'Value too long')
  await db().doc('system/integrations').set({ secrets: { [name]: { ...seal(value), last4: last4(value), updatedAt: FieldValue.serverTimestamp() } } }, { merge: true })
  await audit(actor, 'integration.secret.set', { name }) // never log the value
  return { ok: true }
})
