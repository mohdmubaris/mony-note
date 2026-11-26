import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState, type ReactNode } from 'react'
import { Icon } from '../../src/components/Icon'
import { AppleIcon, FacebookIcon, GoogleIcon } from '../../src/components/Logo'
import { confirmDialog, Skel, Toggle } from '../../src/components/ui'
import { firebaseConfig } from '../../src/lib/auth'
import type { Admin, Integrations, ProviderId, ProviderInput, Source } from './api'

function useFlash() {
  const [s, setS] = useState<string | null>(null)
  return {
    node: (
      <AnimatePresence>
        {s && (
          <motion.div className="toast glass" style={{ position: 'fixed', right: 24, bottom: 24, zIndex: 300 }} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            {s}
          </motion.div>
        )}
      </AnimatePresence>
    ),
    flash: (t: string) => (setS(t), setTimeout(() => setS(null), 2400)),
  }
}

const REDIRECT = `https://${firebaseConfig.authDomain || '<your-project>.firebaseapp.com'}/__/auth/handler`

export function IntegrationsPage({ src, me }: { src: Source; me: Admin }) {
  const [data, setData] = useState<Integrations | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const { node, flash } = useFlash()
  const reload = () =>
    src
      .integrations()
      .then(setData)
      .catch((e) => setErr((e as Error).message))
  useEffect(() => {
    reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  if (!data) return err ? <div className="card auth-err">Couldn't load: {err}</div> : <Skel h={300} r={20} />

  const run = async (label: string, fn: () => Promise<void>) => {
    try {
      await fn()
      flash('✅ ' + label)
      reload()
    } catch (e) {
      flash('⚠️ ' + (e as Error).message)
    }
  }

  return (
    <div className="vstack" style={{ maxWidth: 940, gap: 16 }}>
      <SecurityScore d={data} me={me} />

      <Section title="Sign-in methods" sub="Turn login options on or off. The apps show only the enabled buttons. Secrets go directly to Firebase Auth and are never shown again.">
        <Provider
          id="email"
          name="Email & password"
          icon={<span style={{ fontSize: 22 }}>✉️</span>}
          enabled={data.providers.email.enabled}
          onSave={(i) => run('Email sign-in updated', () => src.setAuthProvider('email', i))}
        >
          <p className="muted" style={{ fontSize: 13.5, margin: 0 }}>Includes password reset and e-mail verification. Customize e-mail texts in Firebase console → Authentication → Templates.</p>
        </Provider>
        <Provider
          id="google"
          name="Google"
          icon={<GoogleIcon size={22} />}
          enabled={data.providers.google.enabled}
          fields={[
            { k: 'clientId', label: 'Web client ID', value: data.providers.google.clientId, placeholder: '1234-abc.apps.googleusercontent.com' },
            { k: 'clientSecret', label: 'Client secret', secret: true, last4: data.providers.google.last4 },
          ]}
          help={<>Google Cloud console → APIs & Services → Credentials → OAuth client (Web). Authorized redirect URI: <Copy text={REDIRECT} /></>}
          onSave={(i) => run('Google sign-in updated', () => src.setAuthProvider('google', i))}
        />
        <Provider
          id="facebook"
          name="Facebook"
          icon={<FacebookIcon size={22} />}
          enabled={data.providers.facebook.enabled}
          fields={[
            { k: 'clientId', label: 'App ID', value: data.providers.facebook.clientId, placeholder: '123456789012345' },
            { k: 'clientSecret', label: 'App secret', secret: true, last4: data.providers.facebook.last4 },
          ]}
          help={<>developers.facebook.com → your app → Facebook Login → Settings → Valid OAuth Redirect URIs: <Copy text={REDIRECT} />. Switch the app to Live mode.</>}
          onSave={(i) => run('Facebook sign-in updated', () => src.setAuthProvider('facebook', i))}
        />
        <Provider
          id="apple"
          name="Apple"
          icon={<span style={{ color: 'var(--text)' }}><AppleIcon size={22} /></span>}
          enabled={data.providers.apple.enabled}
          fields={[
            { k: 'clientId', label: 'Services ID', value: data.providers.apple.clientId, placeholder: 'com.mony.note.signin' },
            { k: 'teamId', label: 'Team ID', value: data.providers.apple.teamId, placeholder: 'ABCDE12345' },
            { k: 'keyId', label: 'Key ID', value: data.providers.apple.keyId, placeholder: 'XYZ987ABCD' },
            { k: 'bundleId', label: 'iOS bundle ID', value: data.providers.apple.bundleId, placeholder: 'com.mony.note' },
            { k: 'clientSecret', label: 'Private key (.p8 contents)', secret: true, multiline: true, last4: data.providers.apple.last4 },
          ]}
          help={<>Apple Developer → Certificates, IDs & Profiles → Identifiers (Services ID with Sign in with Apple) and Keys. Return URL: <Copy text={REDIRECT} /></>}
          onSave={(i) => run('Apple sign-in updated', () => src.setAuthProvider('apple', i))}
        />
      </Section>

      <Section title="Allowed domains" sub="Sign-in only works from these web addresses. Remove anything you don't own.">
        <Domains list={data.authorizedDomains} onSave={(l) => run('Domains saved', () => src.setDomains(l))} />
      </Section>

      <Section title="2-step verification" sub="Lets admins and users protect accounts with an authenticator app (TOTP). Required for every admin.">
        <div className="row" style={{ padding: '6px 0' }}>
          <div className="main">
            <div className="title">Authenticator apps (TOTP)</div>
            <div className="sub">{data.totpMfa ? 'Enabled for this project' : 'Off — admins cannot complete 2-step sign-in'}</div>
          </div>
          <Toggle
            on={data.totpMfa}
            onChange={async (on) => {
              if (!on && !(await confirmDialog({ title: 'Turn off 2-step verification?', text: 'Admins will no longer be able to complete secure sign-in and will lose access to admin data.', ok: 'Turn off', danger: true }))) return
              run(on ? '2-step verification enabled' : '2-step verification disabled', () => src.setTotp(on))
            }}
          />
        </div>
      </Section>

      <Section title="Push notifications" sub="Firebase console → Project settings → Cloud Messaging → Web Push certificates.">
        <PublicField label="Web push public key (VAPID)" value={data.publicConfig.vapidKey} placeholder="BN…" onSave={(v) => run('Push key saved', () => src.savePublic({ vapidKey: v }))} />
      </Section>

      <Section title="Exchange rates" sub="Rates are fetched by your server every 6 hours, so users' phones never contact a third party. A key is optional (more currencies & reliability).">
        <SecretField label="exchangerate-api.com key (optional)" state={data.secrets.fxApiKey} onSave={(v) => run('Exchange-rate key saved', () => src.setSecret('fxApiKey', v))} />
      </Section>
      {node}
    </div>
  )
}

// ───────── building blocks ─────────
function Section({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <motion.div className="card" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
      <b style={{ fontSize: 17 }}>{title}</b>
      <p className="muted" style={{ fontSize: 13.5, margin: '4px 0 14px', lineHeight: 1.45 }}>
        {sub}
      </p>
      <div className="vstack" style={{ gap: 10 }}>
        {children}
      </div>
    </motion.div>
  )
}

function Copy({ text }: { text: string }) {
  const [ok, setOk] = useState(false)
  return (
    <button
      type="button"
      className="copy-chip"
      onClick={async () => {
        await navigator.clipboard.writeText(text)
        setOk(true)
        setTimeout(() => setOk(false), 1500)
      }}
      title="Copy"
    >
      <code>{text}</code> {ok ? '✓' : <Icon name="clipboard" size={13} />}
    </button>
  )
}

interface FieldDef {
  k: string
  label: string
  value?: string
  placeholder?: string
  secret?: boolean
  multiline?: boolean
  last4?: string | null
}

function Provider({ id, name, icon, enabled, fields = [], help, onSave, children }: { id: ProviderId; name: string; icon: ReactNode; enabled: boolean; fields?: FieldDef[]; help?: ReactNode; onSave: (i: ProviderInput) => Promise<void>; children?: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [on, setOn] = useState(enabled)
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((f) => [f.k, f.secret ? '' : f.value ?? ''])))
  const [busy, setBusy] = useState(false)
  const needsSecret = fields.some((f) => f.secret && !f.last4)
  const save = async (enabledNow = on) => {
    setBusy(true)
    try {
      const input: ProviderInput = { enabled: enabledNow, clientId: vals.clientId || undefined, clientSecret: vals.clientSecret || undefined }
      if (id === 'apple') input.apple = { teamId: vals.teamId, keyId: vals.keyId, bundleId: vals.bundleId }
      await onSave(input)
      setVals((v) => ({ ...v, clientSecret: '' })) // never keep secrets in memory
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="prov">
      <div className="hstack" style={{ gap: 12 }}>
        <span className="prov-ico">{icon}</span>
        <button className="grow" style={{ textAlign: 'left' }} onClick={() => setOpen((o) => !o)}>
          <div style={{ fontWeight: 700 }}>{name}</div>
          <div className="muted" style={{ fontSize: 13 }}>
            {on ? (needsSecret && fields.length ? '⚠️ Enabled — secret missing' : 'Enabled') : 'Off'} · {open ? 'hide settings' : 'settings'}
          </div>
        </button>
        <Toggle
          on={on}
          onChange={async (v) => {
            if (v && fields.length && needsSecret && !vals.clientSecret) {
              setOpen(true)
              return
            }
            setOn(v)
            await save(v)
          }}
        />
      </div>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: 'hidden' }}>
            <div style={{ paddingTop: 14 }}>
              {children}
              {fields.map((f) => (
                <div key={f.k} className="field">
                  <label>
                    {f.label} {f.secret && <span className="tag" style={{ '--c': f.last4 ? 'var(--green)' : 'var(--orange)' } as React.CSSProperties}>{f.last4 ? `set ••••${f.last4}` : 'not set'}</span>}
                  </label>
                  {f.multiline ? (
                    <textarea className="input" rows={4} autoComplete="off" spellCheck={false} placeholder={f.last4 ? 'Paste a new key to replace (current key is hidden)' : '-----BEGIN PRIVATE KEY-----'} value={vals[f.k]} onChange={(e) => setVals({ ...vals, [f.k]: e.target.value })} style={{ fontFamily: 'ui-monospace, monospace', fontSize: 12.5 }} />
                  ) : (
                    <input className="input" type={f.secret ? 'password' : 'text'} autoComplete={f.secret ? 'new-password' : 'off'} spellCheck={false} placeholder={f.secret ? (f.last4 ? 'Enter a new value to replace (hidden)' : 'Paste secret') : f.placeholder} value={vals[f.k]} onChange={(e) => setVals({ ...vals, [f.k]: e.target.value })} />
                  )}
                </div>
              ))}
              {help && <p className="muted" style={{ fontSize: 13, lineHeight: 1.6, margin: '0 0 12px' }}>{help}</p>}
              <button className="btn primary sm" disabled={busy} onClick={() => save()}>
                {busy ? 'Saving…' : 'Save'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function SecretField({ label, state, onSave, generate }: { label: string; state: { set: boolean; last4: string | null; updatedAt: number | null }; onSave: (v: string) => Promise<void>; generate?: boolean }) {
  const [v, setV] = useState('')
  const [shown, setShown] = useState<string | null>(null)
  return (
    <div className="field" style={{ marginBottom: 6 }}>
      <label>
        {label}{' '}
        <span className="tag" style={{ '--c': state.set ? 'var(--green)' : 'var(--orange)' } as React.CSSProperties}>
          {state.set ? `set ••••${state.last4}` : 'not set'}
        </span>
        {state.updatedAt && <span className="muted"> · updated {new Date(state.updatedAt).toLocaleDateString()}</span>}
      </label>
      <div className="hstack" style={{ gap: 8, flexWrap: 'wrap' }}>
        <input className="input grow" type="password" autoComplete="new-password" spellCheck={false} placeholder={state.set ? 'Enter a new value to replace (current value is hidden)' : 'Paste value'} value={v} onChange={(e) => setV(e.target.value)} style={{ minWidth: 220 }} />
        {generate && (
          <button
            className="btn sm"
            onClick={() => {
              const s = 'rc_' + [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('')
              setV(s)
              setShown(s)
            }}
          >
            Generate
          </button>
        )}
        <button
          className="btn primary sm"
          disabled={!v}
          onClick={async () => {
            await onSave(v)
            setV('')
            setShown(null)
          }}
        >
          Save
        </button>
        {state.set && (
          <button
            className="btn sm danger"
            onClick={async () => {
              if (await confirmDialog({ title: 'Remove this secret?', ok: 'Remove', danger: true })) await onSave('')
            }}
          >
            Remove
          </button>
        )}
      </div>
      {shown && (
        <p className="muted" style={{ fontSize: 12.5, margin: '6px 0 0' }}>
          Copy it now — it won't be shown again after saving: <Copy text={shown} />
        </p>
      )}
    </div>
  )
}

function PublicField({ label, value, placeholder, onSave }: { label: string; value?: string; placeholder?: string; onSave: (v: string) => Promise<void> }) {
  const [v, setV] = useState(value ?? '')
  return (
    <div className="field" style={{ marginBottom: 6 }}>
      <label>
        {label} <span className="tag" style={{ '--c': 'var(--text-2)' } as React.CSSProperties}>public</span>
      </label>
      <div className="hstack" style={{ gap: 8 }}>
        <input className="input grow" spellCheck={false} placeholder={placeholder} value={v} onChange={(e) => setV(e.target.value.trim())} />
        <button className="btn primary sm" disabled={v === (value ?? '')} onClick={() => onSave(v)}>
          Save
        </button>
      </div>
    </div>
  )
}

function Domains({ list, onSave }: { list: string[]; onSave: (l: string[]) => Promise<void> }) {
  const [items, setItems] = useState(list)
  const [add, setAdd] = useState('')
  const dirty = JSON.stringify(items) !== JSON.stringify(list)
  const valid = /^(localhost|[a-z0-9-]+(\.[a-z0-9-]+)+)$/.test(add.trim().toLowerCase())
  return (
    <>
      <div className="hstack wrap" style={{ gap: 8 }}>
        {items.map((d) => (
          <span key={d} className="chip" style={{ '--c': d === 'localhost' ? 'var(--orange)' : 'var(--accent)' } as React.CSSProperties}>
            {d === 'localhost' && '⚠️ '}
            {d}
            <button aria-label={`Remove ${d}`} onClick={() => setItems(items.filter((x) => x !== d))} style={{ marginLeft: 4, opacity: 0.7 }}>
              <Icon name="close" size={14} />
            </button>
          </span>
        ))}
      </div>
      {items.includes('localhost') && <p className="muted" style={{ fontSize: 13, margin: 0 }}>⚠️ Remove <b>localhost</b> before going live (it is only for development).</p>}
      <div className="hstack" style={{ gap: 8 }}>
        <input className="input grow" placeholder="app.yourdomain.com" value={add} onChange={(e) => setAdd(e.target.value)} />
        <button className="btn sm" disabled={!valid || items.includes(add.trim().toLowerCase())} onClick={() => (setItems([...items, add.trim().toLowerCase()]), setAdd(''))}>
          Add
        </button>
        <button className="btn primary sm" disabled={!dirty} onClick={() => onSave(items)}>
          Save
        </button>
      </div>
    </>
  )
}

function SecurityScore({ d, me }: { d: Integrations; me: Admin }) {
  const checks: [boolean, string][] = [
    [me.mfa, 'You signed in with 2-step verification'],
    [d.totpMfa, '2-step verification is enabled for the project'],
    [!d.authorizedDomains.includes('localhost'), 'No development domains (localhost) allowed'],
    [!(['google', 'facebook', 'apple'] as const).some((p) => d.providers[p].enabled && !d.providers[p].secretSet && p !== 'google'), 'Every enabled social login has its secret set'],
    [!!d.publicConfig.auth, 'Sign-in methods are explicitly configured'],
  ]
  const ok = checks.filter((c) => c[0]).length
  const pct = Math.round((ok / checks.length) * 100)
  const color = pct >= 90 ? 'var(--green)' : pct >= 60 ? 'var(--orange)' : 'var(--red)'
  return (
    <div className="card" style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: 20, alignItems: 'center' }}>
      <div style={{ width: 96, height: 96, borderRadius: '50%', display: 'grid', placeItems: 'center', background: `conic-gradient(${color} ${pct * 3.6}deg, var(--card-3) 0)` }}>
        <div style={{ width: 78, height: 78, borderRadius: '50%', background: 'var(--card)', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 22 }}>{pct}%</div>
      </div>
      <div>
        <b style={{ fontSize: 17 }}>Security score</b>
        <div className="vstack" style={{ gap: 6, marginTop: 8 }}>
          {checks.map(([pass, label]) => (
            <div key={label} className="hstack" style={{ gap: 8, fontSize: 14 }}>
              <span style={{ color: pass ? 'var(--green)' : 'var(--orange)' }}>{pass ? '✔' : '!'}</span>
              <span className={pass ? 'muted' : ''}>{label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
