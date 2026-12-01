import { AnimatePresence, motion } from 'framer-motion'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Icon, type IconName } from '../../src/components/Icon'
import { GoogleIcon, Logo } from '../../src/components/Logo'
import { confirmDialog, ConfirmHost, Sheet, Skel, Toggle } from '../../src/components/ui'
import { authConfigured, getSource, MfaRequired, PERMS, type Admin, type AppConfig, type AuditRow, type ErrorRow, type Perm, type Source, type StaffRow, type Ticket, type UserRow } from './api'
import { IntegrationsPage } from './integrations'
import { Donations, MfaCard, PrivacyRequests, Push, ReportsCard, SmsFormats } from './pages2'
import { AppLinks, InAppNotices } from './pages3'
import { ProPlan } from './pro'

type Page = 'pro' | 'dashboard' | 'users' | 'support' | 'errors' | 'content' | 'sms' | 'push' | 'notices' | 'apps' | 'donations' | 'privacy' | 'staff' | 'audit' | 'security' | 'integrations'
const NAV: { id: Page; label: string; icon: IconName; perm?: Perm; owner?: boolean }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: 'overview', perm: 'analytics' },
  { id: 'users', label: 'Users', icon: 'globe', perm: 'users.view' },
  { id: 'pro', label: 'Pro plan', icon: 'sparkle', owner: true },
  { id: 'donations', label: 'Donations (old)', icon: 'sparkle', owner: true },
  { id: 'support', label: 'Support', icon: 'message', perm: 'support' },
  { id: 'errors', label: 'Errors', icon: 'bolt', perm: 'errors' },
  { id: 'content', label: 'Announcements', icon: 'bell', perm: 'content' },
  { id: 'notices', label: 'In-app notifications', icon: 'bell', perm: 'content' },
  { id: 'push', label: 'Push notifications', icon: 'phone', perm: 'content' },
  { id: 'apps', label: 'App links & ideas', icon: 'trend', perm: 'content' },
  { id: 'sms', label: 'SMS formats', icon: 'message', perm: 'content' },
  { id: 'privacy', label: 'Privacy requests', icon: 'eyeOff', owner: true },
  { id: 'integrations', label: 'Integrations', icon: 'globe', owner: true },
  { id: 'staff', label: 'Staff', icon: 'shield', owner: true },
  { id: 'audit', label: 'Audit log', icon: 'file', owner: true },
  { id: 'security', label: 'Security & reports', icon: 'lock', owner: true },
]
const allowed = (a: Admin, n: (typeof NAV)[number]) => a.role === 'owner' || (!n.owner && (!n.perm || a.perms.includes(n.perm)))

const DAY = 86400000
const ago = (t: number) => {
  if (!t) return '—'
  const s = (Date.now() - t) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`
  return new Date(t).toLocaleDateString()
}
const PLAT: Record<string, string> = { ios: ' iOS', android: '🤖 Android', web: '🌐 Web', desktop: '💻 Desktop', 'ios-web': '🌐 iOS web', 'android-web': '🌐 Android web' }

// ─────────────────────────────────────────────────────────────────────────────
export function AdminApp() {
  const [demo, setDemo] = useState(() => !authConfigured || sessionStorage.getItem('demo-admin') === '1')
  const src = useMemo(() => getSource(demo), [demo])
  const [me, setMe] = useState<Admin | null | undefined>(undefined)
  const [theme, setTheme] = useState(() => localStorage.getItem('admin-theme') || 'dark')
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('admin-theme', theme)
  }, [theme])
  useEffect(() => {
    src.me().then(setMe).catch(() => setMe(null))
  }, [src])

  if (me === undefined)
    return (
      <div className="fullscreen center-col">
        <Logo size={64} animated />
      </div>
    )
  if (!me) return <Login src={src} onIn={setMe} onDemo={() => setDemo(true)} />
  const out = async () => (await src.signOut(), setMe(null))
  // 2-step verification is mandatory for every admin: no dashboard until it's set up and used
  if (!me.mfa) return <MfaGate src={src} me={me} onDone={out} />
  return <Shell src={src} me={me} theme={theme} setTheme={setTheme} onOut={out} />
}

function MfaGate({ src, me, onDone }: { src: Source; me: Admin; onDone: () => void }) {
  return (
    <div className="ambient-wrap">
      <Ambient />
      <motion.div className="admin-login glass" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} style={{ width: 'min(480px, 100%)' }}>
        <div className="center" style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 44 }}>🔐</div>
          <h1>Protect your admin account</h1>
          <p className="muted" style={{ margin: 0, lineHeight: 1.5 }}>
            Hi {me.name || me.email}. 2-step verification is required for everyone with admin access. Set up an authenticator app, then sign in again.
          </p>
        </div>
        <MfaCard src={src} onEnrolled={onDone} />
        <button className="btn block mt" onClick={onDone}>
          Sign out
        </button>
      </motion.div>
      <ConfirmHost />
    </div>
  )
}

// ───────────────────────── Login ─────────────────────────
function Login({ src, onIn, onDemo }: { src: Source; onIn: (a: Admin) => void; onDemo: () => void }) {
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [mfa, setMfa] = useState<MfaRequired | null>(null)
  const [code, setCode] = useState('')
  const go = async (fn: () => Promise<Admin>) => {
    setBusy(true)
    setErr(null)
    try {
      onIn(await fn())
    } catch (e) {
      if (e instanceof MfaRequired) setMfa(e)
      else setErr((e as Error).message || 'Sign-in failed')
    } finally {
      setBusy(false)
    }
  }
  if (mfa)
    return (
      <div className="ambient-wrap">
        <Ambient />
        <motion.div className="admin-login glass center" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }}>
          <div style={{ fontSize: 44 }}>🔐</div>
          <h1>2-step verification</h1>
          <p className="muted">Enter the 6-digit code from your authenticator app.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              go(() => mfa.resolve(code))
            }}
          >
            <input autoFocus className="input num center" inputMode="numeric" autoComplete="one-time-code" maxLength={6} style={{ fontSize: 28, letterSpacing: '0.4em', height: 62 }} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
            {err && <div className="auth-err mt">{err}</div>}
            <button className="btn primary block mt" disabled={busy || code.length !== 6}>
              {busy ? 'Checking…' : 'Verify'}
            </button>
          </form>
        </motion.div>
      </div>
    )
  return (
    <div className="ambient-wrap">
      <Ambient />
      <motion.div className="admin-login glass" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
        <div className="center">
          <Logo size={60} animated />
          <h1>Money Note Admin</h1>
          <p className="muted">Restricted area · owner and staff only</p>
        </div>
        {!authConfigured ? (
          <>
            <div className="auth-note">
              <Icon name="info" size={18} />
              <span>Firebase isn't connected yet, so real admin sign-in is off. You can preview the dashboard with sample data.</span>
            </div>
            <button className="btn primary block" onClick={() => (onDemo(), go(() => src.signIn('', '')))}>
              Preview with demo data
            </button>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              go(() => src.signIn(email, pw))
            }}
          >
            <div className="auth-field">
              <Icon name="mail" size={18} className="auth-field-ico" />
              <input className="input" type="email" autoComplete="username" placeholder="Admin email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="auth-field">
              <Icon name="lock" size={18} className="auth-field-ico" />
              <input className="input" type="password" autoComplete="current-password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} />
            </div>
            {err && <div className="auth-err">{err}</div>}
            <button className="btn primary block" disabled={busy}>
              {busy ? 'Checking…' : 'Sign in'}
            </button>
            <button type="button" className="social-btn google" style={{ width: '100%', marginTop: 10 }} onClick={() => go(() => src.signInGoogle())} disabled={busy}>
              <GoogleIcon /> Sign in with Google
            </button>
            <p className="muted center" style={{ fontSize: 12.5, marginTop: 14 }}>
              Sessions end when you close the browser. All actions are logged.
            </p>
          </form>
        )}
      </motion.div>
      <ConfirmHost />
    </div>
  )
}

function Ambient() {
  return (
    <div className="ambient" aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
      <i />
    </div>
  )
}

// ───────────────────────── Shell ─────────────────────────
function Shell({ src, me, theme, setTheme, onOut }: { src: Source; me: Admin; theme: string; setTheme: (t: string) => void; onOut: () => void }) {
  const nav = NAV.filter((n) => allowed(me, n))
  const [page, setPageState] = useState<Page>(() => {
    const h = location.hash.slice(2) as Page
    return nav.some((n) => n.id === h) ? h : nav[0]?.id ?? 'dashboard'
  })
  const setPage = (p: Page) => {
    location.hash = '/' + p
    setPageState(p)
  }
  const [menu, setMenu] = useState(false)
  // auto sign-out after 15 minutes without activity
  useEffect(() => {
    let last = Date.now()
    const bump = () => (last = Date.now())
    const evs = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    evs.forEach((e) => window.addEventListener(e, bump, { passive: true }))
    const t = setInterval(() => Date.now() - last > 15 * 60 * 1000 && onOut(), 30000)
    return () => (evs.forEach((e) => window.removeEventListener(e, bump)), clearInterval(t))
  }, [onOut])
  useEffect(() => {
    const on = () => {
      const h = location.hash.slice(2) as Page
      if (nav.some((n) => n.id === h)) setPageState(h)
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [nav])
  return (
    <div className="admin">
      <Ambient />
      <aside className={`admin-side glass${menu ? ' open' : ''}`}>
        <div className="brand-row">
          <Logo size={34} />
          <div>
            <div style={{ fontWeight: 800 }}>Money Note</div>
            <div className="muted" style={{ fontSize: 12 }}>
              Admin {src.demo && '· demo'}
            </div>
          </div>
        </div>
        {nav.map((n) => (
          <button key={n.id} className={`side-item${page === n.id ? ' active' : ''}`} onClick={() => (setPage(n.id), setMenu(false))}>
            {page === n.id && <motion.span layoutId="adm-hl" className="tab-hl" />}
            <Icon name={n.icon} /> {n.label}
          </button>
        ))}
        <div className="side-foot">
          <div className="me-card">
            <span className="avatar" style={{ width: 36, height: 36, fontSize: 14 }}>
              {(me.name || me.email)[0]?.toUpperCase()}
            </span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 650, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{me.name || me.email}</div>
              <span className="tag" style={{ '--c': me.role === 'owner' ? 'var(--orange)' : 'var(--accent)' } as React.CSSProperties}>
                {me.role}
              </span>
            </div>
          </div>
          <div className="hstack" style={{ gap: 8 }}>
            <button className="btn sm grow" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} />
            </button>
            <button className="btn sm grow" onClick={onOut}>
              Sign out
            </button>
          </div>
        </div>
      </aside>
      <main className="admin-main">
        <div className="admin-top">
          <button className="icon-btn menu-btn" onClick={() => setMenu((m) => !m)} aria-label="Menu">
            <Icon name="filter" />
          </button>
          <h1>{nav.find((n) => n.id === page)?.label}</h1>
          {src.demo && <span className="tag" style={{ '--c': 'var(--orange)' } as React.CSSProperties}>Demo data</span>}
        </div>
        <AnimatePresence mode="wait">
          <motion.div key={page} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
            {page === 'dashboard' && <Dashboard src={src} go={setPage} />}
            {page === 'users' && <Users src={src} me={me} />}
            {page === 'support' && <Support src={src} />}
            {page === 'errors' && <Errors src={src} />}
            {page === 'content' && <Content src={src} />}
            {page === 'staff' && <Staff src={src} />}
            {page === 'audit' && <Audit src={src} />}
            {page === 'security' && (
              <div className="vstack" style={{ maxWidth: 820 }}>
                <MfaCard src={src} />
                <ReportsCard src={src} />
                <Security />
              </div>
            )}
            {page === 'sms' && <SmsFormats src={src} />}
            {page === 'push' && <Push src={src} />}
            {page === 'donations' && <Donations src={src} />}
            {page === 'pro' && <ProPlan src={src} />}
            {page === 'notices' && <InAppNotices src={src} />}
            {page === 'apps' && <AppLinks src={src} />}
            {page === 'privacy' && <PrivacyRequests src={src} />}
            {page === 'integrations' && <IntegrationsPage src={src} me={me} />}
          </motion.div>
        </AnimatePresence>
      </main>
      <ConfirmHost />
    </div>
  )
}

function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const reload = useCallback(() => {
    fn()
      .then(setData)
      .catch((e) => setErr((e as Error).message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  useEffect(reload, [reload])
  return { data, err, reload, setData }
}

function Loading() {
  return (
    <div className="vstack">
      <div className="kpis">
        {[0, 1, 2, 3].map((i) => (
          <Skel key={i} h={104} r={20} />
        ))}
      </div>
      <Skel h={260} r={20} />
    </div>
  )
}

function Kpi({ label, value, sub, icon, color, i = 0 }: { label: string; value: ReactNode; sub?: ReactNode; icon: string; color: string; i?: number }) {
  return (
    <motion.div className="card kpi" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
      <div className="hstack" style={{ justifyContent: 'space-between' }}>
        <span className="muted" style={{ fontSize: 13.5, fontWeight: 600 }}>
          {label}
        </span>
        <span className="kpi-ico" style={{ background: `color-mix(in srgb, ${color} 18%, transparent)` }}>
          {icon}
        </span>
      </div>
      <div className="kpi-v num">{value}</div>
      {sub && <div className="muted" style={{ fontSize: 13 }}>{sub}</div>}
    </motion.div>
  )
}

// ───────────────────────── Dashboard ─────────────────────────
function Dashboard({ src, go }: { src: Source; go: (p: Page) => void }) {
  const users = useLoad(() => src.users())
  const tickets = useLoad(() => src.tickets())
  const errors = useLoad(() => src.errors())
  const cfg = useLoad(() => src.config())
  const ping = useLoad(() => src.ping())
  if (!users.data) return users.err ? <ErrorBox msg={users.err} /> : <Loading />
  const u = users.data
  const now = Date.now()
  const active = (d: number) => u.filter((x) => now - x.lastActiveAt < d * DAY).length
  const new30 = u.filter((x) => now - x.createdAt < 30 * DAY).length
  const prev30 = u.filter((x) => now - x.createdAt >= 30 * DAY && now - x.createdAt < 60 * DAY).length
  const growth = prev30 ? Math.round(((new30 - prev30) / prev30) * 100) : 100
  const avgTx = u.length ? Math.round(u.reduce((s, x) => s + (x.stats?.transactions ?? 0), 0) / u.length) : 0
  const openT = tickets.data?.filter((t) => t.status !== 'resolved').length ?? 0
  const err24 = errors.data?.filter((e) => now - e.at < DAY).length ?? 0

  const signups = Array.from({ length: 30 }, (_, i) => {
    const start = new Date(now - (29 - i) * DAY)
    start.setHours(0, 0, 0, 0)
    const end = start.getTime() + DAY
    return { label: start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), v: u.filter((x) => x.createdAt >= start.getTime() && x.createdAt < end).length, a: u.filter((x) => x.lastActiveAt >= start.getTime() && x.lastActiveAt < end).length }
  })
  const by = (k: (x: UserRow) => string) => {
    const m = new Map<string, number>()
    u.forEach((x) => m.set(k(x), (m.get(k(x)) ?? 0) + 1))
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }
  const plat = by((x) => x.platform || 'unknown')
  const ver = by((x) => x.version || '?')
  const countries = by((x) => x.country || 'Unknown').slice(0, 6)
  const adoption = [
    { l: 'Smart capture (SMS/email)', v: u.filter((x) => x.stats?.captured > 0).length },
    { l: 'Budgets', v: u.filter((x) => x.stats?.budgets > 0).length },
    { l: 'Saving goals', v: u.filter((x) => x.stats?.goals > 0).length },
    { l: 'Planned / recurring', v: u.filter((x) => x.stats?.planned > 0).length },
    { l: 'Multiple accounts', v: u.filter((x) => x.stats?.accounts > 1).length },
  ]
  const healthy = (ping.data ?? 999) < 800 && !cfg.data?.maintenance?.on

  return (
    <div className="vstack" style={{ gap: 16 }}>
      <div className="card status-bar">
        <span className={`dot ${healthy ? 'ok' : 'warn'}`} />
        <b>{cfg.data?.maintenance?.on ? 'Maintenance mode is ON' : healthy ? 'All systems normal' : 'Slow response'}</b>
        <span className="muted">· database {ping.data != null ? `${ping.data} ms` : '…'}</span>
        <span className="muted">· min app version {cfg.data?.minVersion || '—'}</span>
        <span className="muted">· announcement {cfg.data?.announcement?.text ? 'live' : 'none'}</span>
      </div>
      <div className="kpis">
        <Kpi i={0} label="Total users" value={u.length.toLocaleString()} sub={`${growth >= 0 ? '▲' : '▼'} ${Math.abs(growth)}% new vs last 30d`} icon="👥" color="var(--blue)" />
        <Kpi i={1} label="Active today" value={active(1)} sub={`${active(7)} this week · ${active(30)} this month`} icon="⚡" color="var(--green)" />
        <Kpi i={2} label="New users (30d)" value={new30} sub={`${Math.round(new30 / 30 * 10) / 10} per day`} icon="✨" color="var(--purple)" />
        <Kpi i={3} label="Stickiness" value={`${active(30) ? Math.round((active(1) / active(30)) * 100) : 0}%`} sub="daily ÷ monthly active" icon="🧲" color="var(--teal)" />
        <Kpi i={4} label="Avg transactions / user" value={avgTx} sub="engagement" icon="🧾" color="var(--orange)" />
        <Kpi i={5} label="Open tickets" value={<button onClick={() => go('support')}>{openT}</button>} sub="support queue" icon="💬" color="var(--pink)" />
        <Kpi i={6} label="Errors (24h)" value={<button onClick={() => go('errors')}>{err24}</button>} sub={`${errors.data?.length ?? 0} in the last reports`} icon="🐞" color="var(--red)" />
        <Kpi i={7} label="Disabled accounts" value={u.filter((x) => x.disabled).length} icon="⛔" color="var(--text-2)" />
      </div>

      <div className="card">
        <div className="hstack" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <b>Last 30 days</b>
          <span className="hstack muted" style={{ gap: 14, fontSize: 13 }}>
            <span className="hstack" style={{ gap: 6 }}>
              <i className="lg" style={{ background: 'var(--accent)' }} /> new users
            </span>
            <span className="hstack" style={{ gap: 6 }}>
              <i className="lg" style={{ background: 'var(--green)' }} /> active users
            </span>
          </span>
        </div>
        <Bars data={signups} />
      </div>

      <div className="grid-3">
        <Breakdown title="Platforms" rows={plat.map(([k, v]) => [PLAT[k] ?? k, v])} total={u.length} color="var(--accent)" />
        <Breakdown title="App versions" rows={ver.map(([k, v]) => ['v' + k, v])} total={u.length} color="var(--purple)" />
        <Breakdown title="Top countries" rows={countries} total={u.length} color="var(--orange)" />
      </div>

      <div className="grid-2">
        <div className="card">
          <b>Feature adoption</b>
          <div className="vstack" style={{ marginTop: 12, gap: 12 }}>
            {adoption.map((a, i) => (
              <div key={a.l}>
                <div className="hstack" style={{ justifyContent: 'space-between', fontSize: 14, marginBottom: 6 }}>
                  <span>{a.l}</span>
                  <span className="muted num">{u.length ? Math.round((a.v / u.length) * 100) : 0}%</span>
                </div>
                <div className="progress">
                  <motion.i initial={{ width: 0 }} animate={{ width: `${u.length ? (a.v / u.length) * 100 : 0}%` }} transition={{ delay: i * 0.06, duration: 0.8 }} style={{ '--c': 'var(--green)' } as React.CSSProperties} />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="card">
          <div className="hstack" style={{ justifyContent: 'space-between' }}>
            <b>Latest feedback</b>
            <button className="link-btn" onClick={() => go('support')}>
              Open support
            </button>
          </div>
          <div className="vstack" style={{ marginTop: 10, gap: 10 }}>
            {(tickets.data ?? []).slice(0, 4).map((t) => (
              <div key={t.id} className="mini-ticket">
                <span className="tag" style={{ '--c': t.kind === 'bug' ? 'var(--red)' : t.kind === 'idea' ? 'var(--orange)' : 'var(--accent)' } as React.CSSProperties}>
                  {t.kind}
                </span>
                <span className="grow" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {t.message}
                </span>
                <span className="muted" style={{ fontSize: 12 }}>
                  {ago(t.at)}
                </span>
              </div>
            ))}
            {!tickets.data?.length && <div className="muted">No feedback yet.</div>}
          </div>
        </div>
      </div>
      <p className="muted" style={{ fontSize: 13 }}>
        🔒 By design, admins can see usage counts only. Users' amounts, notes, merchants and bank messages never leave their device.
      </p>
    </div>
  )
}

function Bars({ data }: { data: { label: string; v: number; a: number }[] }) {
  const max = Math.max(1, ...data.map((d) => Math.max(d.v, d.a)))
  const [h, setH] = useState<number | null>(null)
  const sel = data[h ?? data.length - 1]
  return (
    <>
      <div className="muted" style={{ fontSize: 13, marginBottom: 8 }}>
        {sel.label}: <b style={{ color: 'var(--text)' }}>{sel.v}</b> new · <b style={{ color: 'var(--text)' }}>{sel.a}</b> active
      </div>
      <div className="bars" onMouseLeave={() => setH(null)}>
        {data.map((d, i) => (
          <button key={i} className="bar-col" onMouseEnter={() => setH(i)} onClick={() => setH(i)} style={{ opacity: h == null || h === i ? 1 : 0.45 }} aria-label={`${d.label}: ${d.v} new, ${d.a} active`}>
            <motion.i initial={{ height: 0 }} animate={{ height: `${(d.a / max) * 100}%` }} transition={{ delay: i * 0.015, duration: 0.6 }} style={{ background: 'color-mix(in srgb, var(--green) 70%, transparent)' }} />
            <motion.i initial={{ height: 0 }} animate={{ height: `${(d.v / max) * 100}%` }} transition={{ delay: i * 0.015 + 0.05, duration: 0.6 }} style={{ background: 'var(--accent)' }} />
          </button>
        ))}
      </div>
    </>
  )
}

function Breakdown({ title, rows, total, color }: { title: string; rows: [string, number][]; total: number; color: string }) {
  return (
    <div className="card">
      <b>{title}</b>
      <div className="vstack" style={{ marginTop: 12, gap: 10 }}>
        {rows.slice(0, 6).map(([k, v], i) => (
          <div key={k}>
            <div className="hstack" style={{ justifyContent: 'space-between', fontSize: 14, marginBottom: 5 }}>
              <span>{k}</span>
              <span className="muted num">
                {v} · {total ? Math.round((v / total) * 100) : 0}%
              </span>
            </div>
            <div className="progress" style={{ height: 6 }}>
              <motion.i initial={{ width: 0 }} animate={{ width: `${total ? (v / total) * 100 : 0}%` }} transition={{ delay: i * 0.05, duration: 0.7 }} style={{ '--c': color } as React.CSSProperties} />
            </div>
          </div>
        ))}
        {!rows.length && <div className="muted">No data yet.</div>}
      </div>
    </div>
  )
}

function ErrorBox({ msg }: { msg: string }) {
  return (
    <div className="card auth-err" style={{ padding: 18 }}>
      Couldn't load: {msg}
    </div>
  )
}

// ───────────────────────── Users ─────────────────────────
function Users({ src, me }: { src: Source; me: Admin }) {
  const { data, err, reload } = useLoad(() => src.users())
  const [q, setQ] = useState('')
  const [plat, setPlat] = useState('all')
  const [sel, setSel] = useState<UserRow | null>(null)
  const canManage = me.role === 'owner' || me.perms.includes('users.manage')
  if (!data) return err ? <ErrorBox msg={err} /> : <Loading />
  const list = data.filter((u) => (plat === 'all' || u.platform === plat) && (!q || `${u.name} ${u.email} ${u.country}`.toLowerCase().includes(q.toLowerCase())))
  const plats = [...new Set(data.map((u) => u.platform))]
  return (
    <>
      <div className="toolbar">
        <div className="search">
          <Icon name="search" size={18} />
          <input className="input" placeholder="Search name, email, country…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="chips">
          {['all', ...plats].map((p) => (
            <button key={p} className={`chip${plat === p ? ' on' : ''}`} onClick={() => setPlat(p)}>
              {p === 'all' ? 'All' : PLAT[p] ?? p}
            </button>
          ))}
        </div>
        <span className="muted">{list.length} users</span>
      </div>
      <div className="card flush table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>User</th>
              <th>Platform</th>
              <th>Country</th>
              <th>Transactions</th>
              <th>Last active</th>
              <th>Joined</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {list.slice(0, 300).map((u) => (
              <tr key={u.uid} onClick={() => setSel(u)}>
                <td>
                  <div className="hstack" style={{ gap: 10 }}>
                    <span className="avatar" style={{ width: 32, height: 32, fontSize: 13 }}>
                      {(u.name || u.email || '?')[0]?.toUpperCase()}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600 }}>{u.name || '—'}</div>
                      <div className="muted" style={{ fontSize: 12.5 }}>
                        {u.email}
                      </div>
                    </div>
                  </div>
                </td>
                <td>{PLAT[u.platform] ?? u.platform}</td>
                <td>{u.country || '—'}</td>
                <td className="num">{u.stats?.transactions ?? 0}</td>
                <td>{ago(u.lastActiveAt)}</td>
                <td>{u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'}</td>
                <td>{u.disabled ? <span className="tag" style={{ '--c': 'var(--red)' } as React.CSSProperties}>disabled</span> : <span className="tag" style={{ '--c': 'var(--green)' } as React.CSSProperties}>active</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.length && <div className="muted center" style={{ padding: 30 }}>No users match.</div>}
      </div>
      <Sheet open={!!sel} onClose={() => setSel(null)} title="User">
        {sel && (
          <div>
            <div className="center" style={{ marginBottom: 16 }}>
              <span className="avatar" style={{ width: 72, height: 72, fontSize: 28, margin: '0 auto' }}>
                {(sel.name || sel.email || '?')[0]?.toUpperCase()}
              </span>
              <div style={{ fontWeight: 750, fontSize: 20, marginTop: 8 }}>{sel.name || '—'}</div>
              <div className="muted">{sel.email}</div>
            </div>
            <div className="list no-icon">
              {[
                ['Platform', PLAT[sel.platform] ?? sel.platform],
                ['App version', sel.version],
                ['Country', sel.country || '—'],
                ['Joined', sel.createdAt ? new Date(sel.createdAt).toLocaleString() : '—'],
                ['Last active', ago(sel.lastActiveAt)],
                ['Transactions', sel.stats?.transactions ?? 0],
                ['Accounts', sel.stats?.accounts ?? 0],
                ['Budgets / goals', `${sel.stats?.budgets ?? 0} / ${sel.stats?.goals ?? 0}`],
                ['Auto-captured', sel.stats?.captured ?? 0],
              ].map(([k, v]) => (
                <div key={String(k)} className="row">
                  <div className="main">{k}</div>
                  <div className="end">{v}</div>
                </div>
              ))}
            </div>
            <p className="note">Financial details are private to the user and not visible to admins.</p>
            {sel.email && (
              <a className="btn block mt" href={`mailto:${encodeURIComponent(sel.email ?? '')}`}>
                <Icon name="mail" size={18} /> Email user
              </a>
            )}
            {canManage && (
              <button
                className={`btn block mt ${sel.disabled ? 'green' : 'danger'}`}
                onClick={async () => {
                  const dis = !sel.disabled
                  if (dis && !(await confirmDialog({ title: 'Disable this account?', text: 'They will be signed out and cannot sign in until you enable it again.', ok: 'Disable', danger: true }))) return
                  await src.setUserDisabled(sel.uid, dis)
                  setSel({ ...sel, disabled: dis })
                  reload()
                }}
              >
                {sel.disabled ? 'Enable account' : 'Disable account'}
              </button>
            )}
          </div>
        )}
      </Sheet>
    </>
  )
}

// ───────────────────────── Support ─────────────────────────
function Support({ src }: { src: Source }) {
  const { data, err, reload } = useLoad(() => src.tickets())
  const users = useLoad(() => src.users())
  const [f, setF] = useState<'open' | 'progress' | 'resolved' | 'all'>('open')
  if (!data) return err ? <ErrorBox msg={err} /> : <Loading />
  const list = data.filter((t) => f === 'all' || t.status === f)
  const email = (uid: string) => users.data?.find((u) => u.uid === uid)?.email
  const avg = data.filter((t) => t.rating).reduce((s, t, _, a) => s + (t.rating ?? 0) / a.length, 0)
  return (
    <>
      <div className="toolbar">
        <div className="chips">
          {(['open', 'progress', 'resolved', 'all'] as const).map((s) => (
            <button key={s} className={`chip${f === s ? ' on' : ''}`} onClick={() => setF(s)}>
              {s === 'progress' ? 'In progress' : s[0].toUpperCase() + s.slice(1)} · {s === 'all' ? data.length : data.filter((t) => t.status === s).length}
            </button>
          ))}
        </div>
        <span className="muted">Average rating ⭐ {avg ? avg.toFixed(1) : '—'}</span>
      </div>
      <div className="vstack">
        <AnimatePresence initial={false}>
          {list.map((t) => (
            <TicketCard key={t.id} t={t} email={email(t.uid)} onChange={async (p) => (await src.setTicket(t.id, p), reload())} />
          ))}
        </AnimatePresence>
        {!list.length && <div className="card muted center">Nothing here 🎉</div>}
      </div>
    </>
  )
}

function TicketCard({ t, email, onChange }: { t: Ticket; email?: string | null; onChange: (p: Partial<Ticket>) => void }) {
  const [note, setNote] = useState(t.note ?? '')
  return (
    <motion.div layout className="card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }}>
      <div className="hstack" style={{ gap: 8, flexWrap: 'wrap' }}>
        <span className="tag" style={{ '--c': t.kind === 'bug' ? 'var(--red)' : t.kind === 'idea' ? 'var(--orange)' : 'var(--accent)' } as React.CSSProperties}>
          {t.kind}
        </span>
        {t.rating && <span>{'⭐'.repeat(t.rating)}</span>}
        <span className="muted" style={{ fontSize: 13 }}>
          {PLAT[t.platform] ?? t.platform} · v{t.version} · {ago(t.at)}
        </span>
      </div>
      <p style={{ margin: '10px 0 12px', lineHeight: 1.5 }}>{t.message}</p>
      <div className="hstack" style={{ gap: 8, flexWrap: 'wrap' }}>
        <select className="input" style={{ width: 160, height: 38 }} value={t.status} onChange={(e) => onChange({ status: e.target.value as Ticket['status'] })}>
          <option value="open">Open</option>
          <option value="progress">In progress</option>
          <option value="resolved">Resolved</option>
        </select>
        <input className="input grow" style={{ height: 38, minWidth: 180 }} placeholder="Internal note" value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => note !== (t.note ?? '') && onChange({ note })} />
        {email && (
          <a className="btn sm" href={`mailto:${encodeURIComponent(email ?? '')}?subject=${encodeURIComponent('Re: your Money Note feedback')}`}>
            <Icon name="mail" size={16} /> Reply
          </a>
        )}
      </div>
    </motion.div>
  )
}

// ───────────────────────── Errors ─────────────────────────
function Errors({ src }: { src: Source }) {
  const { data, err, reload } = useLoad(() => src.errors())
  const [open, setOpen] = useState<string | null>(null)
  if (!data) return err ? <ErrorBox msg={err} /> : <Loading />
  const groups = [...data.reduce((m, e) => m.set(e.message, [...(m.get(e.message) ?? []), e]), new Map<string, ErrorRow[]>()).entries()].sort((a, b) => b[1].length - a[1].length)
  return (
    <div className="vstack">
      {groups.map(([msg, list]) => {
        const users = new Set(list.map((e) => e.uid)).size
        const plats = [...new Set(list.map((e) => PLAT[e.platform] ?? e.platform))].join(', ')
        const vers = [...new Set(list.map((e) => e.version))].join(', ')
        return (
          <div key={msg} className="card">
            <button className="hstack" style={{ width: '100%', textAlign: 'left', gap: 12 }} onClick={() => setOpen(open === msg ? null : msg)}>
              <span className="err-count">{list.length}</span>
              <div className="grow" style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 650, fontFamily: 'ui-monospace, monospace', fontSize: 14 }}>{msg}</div>
                <div className="muted" style={{ fontSize: 13 }}>
                  {users} user{users === 1 ? '' : 's'} · {plats} · v{vers} · last {ago(list[0].at)}
                </div>
              </div>
              <Icon name="chev" style={{ transform: open === msg ? 'rotate(90deg)' : undefined, transition: 'transform .2s', color: 'var(--text-3)' }} />
            </button>
            <AnimatePresence>
              {open === msg && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: 'hidden' }}>
                  <pre className="stack">{list[0].stack || 'No stack trace'}</pre>
                  <button
                    className="btn sm green"
                    onClick={async () => {
                      await src.deleteErrors(list.map((e) => e.id))
                      reload()
                    }}
                  >
                    <Icon name="check" size={16} /> Mark fixed ({list.length})
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )
      })}
      {!groups.length && <div className="card muted center">No errors reported 🎉</div>}
    </div>
  )
}

// ───────────────────────── Announcements & app config ─────────────────────────
function Content({ src }: { src: Source }) {
  const { data, err, reload } = useLoad(() => src.config())
  const [c, setC] = useState<AppConfig | null>(null)
  const [saved, setSaved] = useState(false)
  useEffect(() => setC(data), [data])
  if (!c) return err ? <ErrorBox msg={err} /> : <Loading />
  const save = async (next: AppConfig) => {
    setC(next)
    await src.saveConfig(next)
    setSaved(true)
    setTimeout(() => setSaved(false), 1800)
    reload()
  }
  const ann = c.announcement
  return (
    <div className="vstack" style={{ maxWidth: 760 }}>
      <div className="card">
        <b>📣 Announcement banner</b>
        <p className="muted" style={{ fontSize: 14, margin: '4px 0 12px' }}>
          Shows at the top of the app for every user until they dismiss it.
        </p>
        <AnnouncementForm
          value={ann ?? null}
          onPublish={(text, tone) => save({ ...c, announcement: { text, tone, id: String(Date.now()) } })}
          onClear={() => save({ ...c, announcement: null })}
        />
      </div>
      <div className="card">
        <div className="hstack" style={{ justifyContent: 'space-between' }}>
          <div>
            <b>🛠️ Maintenance mode</b>
            <p className="muted" style={{ fontSize: 14, margin: '4px 0 0' }}>
              Temporarily blocks the app with a friendly message (data stays safe on devices).
            </p>
          </div>
          <Toggle
            on={!!c.maintenance?.on}
            onChange={async (on) => {
              if (on && !(await confirmDialog({ title: 'Turn on maintenance?', text: 'All users will see a maintenance screen until you turn it off.', ok: 'Turn on', danger: true }))) return
              save({ ...c, maintenance: { ...c.maintenance, on } })
            }}
          />
        </div>
        <input className="input mt" placeholder="Message (optional)" value={c.maintenance?.message ?? ''} onChange={(e) => setC({ ...c, maintenance: { on: !!c.maintenance?.on, message: e.target.value } })} onBlur={() => save(c)} />
      </div>
      <div className="card">
        <b>⬆️ Minimum app version</b>
        <p className="muted" style={{ fontSize: 14, margin: '4px 0 12px' }}>
          Older apps are asked to update (use after a critical fix). Current release: 1.0.0
        </p>
        <div className="hstack" style={{ gap: 8 }}>
          <input className="input" style={{ maxWidth: 180 }} placeholder="e.g. 1.0.0" value={c.minVersion ?? ''} onChange={(e) => setC({ ...c, minVersion: e.target.value })} />
          <button className="btn primary sm" onClick={() => save(c)}>
            Save
          </button>
        </div>
      </div>
      <AnimatePresence>{saved && <motion.div className="toast glass" style={{ position: 'fixed', right: 24, bottom: 24 }} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>✅ Saved — users get it on next open</motion.div>}</AnimatePresence>
    </div>
  )
}

function AnnouncementForm({ value, onPublish, onClear }: { value: AppConfig['announcement']; onPublish: (t: string, tone: 'info' | 'warning' | 'success') => void; onClear: () => void }) {
  const [text, setText] = useState(value?.text ?? '')
  const [tone, setTone] = useState<'info' | 'warning' | 'success'>(value?.tone ?? 'info')
  return (
    <>
      <textarea className="input" rows={2} maxLength={160} placeholder="e.g. New: home-screen widgets are here! 🎉" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="hstack mt" style={{ gap: 8, flexWrap: 'wrap' }}>
        {(['info', 'success', 'warning'] as const).map((t) => (
          <button key={t} className={`chip${tone === t ? ' on' : ''}`} onClick={() => setTone(t)}>
            {t === 'info' ? '📣 Info' : t === 'success' ? '🎉 Good news' : '⚠️ Warning'}
          </button>
        ))}
        <div className="grow" />
        {value?.text && (
          <button className="btn sm danger" onClick={onClear}>
            Remove
          </button>
        )}
        <button className="btn sm primary" disabled={!text.trim()} onClick={() => onPublish(text.trim(), tone)}>
          {value?.text ? 'Update' : 'Publish'}
        </button>
      </div>
      {value?.text && <p className="muted" style={{ fontSize: 13, margin: '10px 0 0' }}>Live now: “{value.text}”</p>}
    </>
  )
}

// ───────────────────────── Staff (owner only) ─────────────────────────
function Staff({ src }: { src: Source }) {
  const { data, err, reload } = useLoad(() => src.staff())
  const [edit, setEdit] = useState<Partial<StaffRow> | null>(null)
  const [link, setLink] = useState<string | null>(null)
  if (!data) return err ? <ErrorBox msg={err} /> : <Loading />
  return (
    <div style={{ maxWidth: 900 }}>
      <div className="toolbar">
        <p className="muted" style={{ margin: 0 }}>
          Staff can help run Money Note with only the permissions you give them. Only you (the owner) can add or remove staff.
        </p>
        <button className="btn primary sm" onClick={() => setEdit({ perms: ['support', 'users.view'] })}>
          <Icon name="plus" size={18} /> Add staff
        </button>
      </div>
      <div className="list">
        {data.map((s) => (
          <button key={s.uid} className="row" onClick={() => setEdit(s)}>
            <span className="avatar" style={{ width: 38, height: 38, fontSize: 15 }}>
              {(s.name || s.email)[0]?.toUpperCase()}
            </span>
            <div className="main">
              <div className="title">{s.name || s.email}</div>
              <div className="sub">
                {s.email} · {s.perms.map((p) => PERMS.find((x) => x.id === p)?.label).join(', ') || 'no permissions'}
              </div>
            </div>
            <Icon name="chev" className="chev" />
          </button>
        ))}
        {!data.length && <div className="muted center" style={{ padding: 24 }}>No staff yet.</div>}
      </div>
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit?.uid ? 'Edit staff' : 'Add staff'}>
        {edit && (
          <StaffForm
            s={edit}
            onSave={async (email, name, perms) => {
              if (edit.uid) await src.updateStaff(edit.uid, perms)
              else {
                const r = await src.addStaff(email, name, perms)
                if (r.setupLink) setLink(r.setupLink)
              }
              setEdit(null)
              reload()
            }}
            onRemove={
              edit.uid
                ? async () => {
                    if (!(await confirmDialog({ title: `Remove ${edit.email}?`, text: 'They lose admin access immediately.', ok: 'Remove', danger: true }))) return
                    await src.removeStaff(edit.uid!)
                    setEdit(null)
                    reload()
                  }
                : undefined
            }
          />
        )}
      </Sheet>
      <Sheet open={!!link} onClose={() => setLink(null)} title="Staff added">
        <p className="muted" style={{ lineHeight: 1.5 }}>
          Send this one-time link to the new staff member so they can set their password. Then they sign in at this admin site.
        </p>
        <textarea className="input" readOnly rows={3} value={link ?? ''} onFocus={(e) => e.target.select()} />
        <button className="btn primary block mt" onClick={() => (navigator.clipboard.writeText(link ?? ''), setLink(null))}>
          Copy link
        </button>
      </Sheet>
    </div>
  )
}

function StaffForm({ s, onSave, onRemove }: { s: Partial<StaffRow>; onSave: (email: string, name: string, perms: Perm[]) => Promise<void>; onRemove?: () => void }) {
  const [email, setEmail] = useState(s.email ?? '')
  const [name, setName] = useState(s.name ?? '')
  const [perms, setPerms] = useState<Perm[]>(s.perms ?? [])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  return (
    <>
      {!s.uid && (
        <div className="grid-2">
          <div className="field">
            <label>Email</label>
            <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="field">
            <label>Name</label>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        </div>
      )}
      <div className="section-title sm" style={{ margin: '6px 4px 8px' }}>
        Permissions
      </div>
      <div className="list mb">
        {PERMS.map((p) => (
          <div key={p.id} className="row">
            <div className="main">
              <div className="title" style={{ fontSize: 15.5 }}>
                {p.label}
              </div>
            </div>
            <Toggle on={perms.includes(p.id)} onChange={(on) => setPerms((x) => (on ? [...x, p.id] : x.filter((y) => y !== p.id)))} />
          </div>
        ))}
      </div>
      {err && <div className="auth-err">{err}</div>}
      <button
        className="btn primary block"
        disabled={busy || (!s.uid && !/^\S+@\S+\.\S+$/.test(email))}
        onClick={async () => {
          setBusy(true)
          setErr(null)
          try {
            await onSave(email, name, perms)
          } catch (e) {
            setErr((e as Error).message)
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy ? 'Saving…' : s.uid ? 'Save permissions' : 'Add staff'}
      </button>
      {onRemove && (
        <button className="btn danger block mt" onClick={onRemove}>
          Remove staff access
        </button>
      )}
    </>
  )
}

// ───────────────────────── Audit (owner only) ─────────────────────────
function Audit({ src }: { src: Source }) {
  const { data, err } = useLoad(() => src.audit())
  if (!data) return err ? <ErrorBox msg={err} /> : <Loading />
  return (
    <div className="card flush table-wrap" style={{ maxWidth: 900 }}>
      <table className="table">
        <thead>
          <tr>
            <th>When</th>
            <th>Who</th>
            <th>Action</th>
            <th>Details</th>
          </tr>
        </thead>
        <tbody>
          {data.map((a: AuditRow) => (
            <tr key={a.id}>
              <td>{new Date(a.at).toLocaleString()}</td>
              <td>{a.actor}</td>
              <td>
                <span className="tag">{a.action}</span>
              </td>
              <td className="muted" style={{ fontSize: 13 }}>
                {Object.entries(a.detail ?? {})
                  .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`)
                  .join(' · ')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ───────────────────────── Security checklist (owner) ─────────────────────────
function Security() {
  const items: [string, string][] = [
    ['Only one owner', 'The owner role can only be set by the create-owner script on your PC with your private service-account key. The script refuses to create a second owner.'],
    ['No admin from the apps', 'Roles are Firebase custom claims. Phones and browsers cannot set them, and the security rules reject any user trying to write role fields.'],
    ['Admin site is separate', 'The admin dashboard is a different build (dist-admin) on its own private address. It is not inside the iOS, Android or desktop apps.'],
    ['Turn on 2-step verification', 'Firebase console → Authentication → Sign-in method → Multi-factor authentication. Enroll your phone for the owner account.'],
    ['Protect the service-account key', 'Never commit it to Git or send it to anyone. You only need it when running the owner script.'],
    ['Users\' money stays private', 'Admins see counts and profiles only. Financial details are readable only by the user themselves.'],
    ['Everything is logged', 'Adding/removing staff, disabling users and ownership changes are written to the audit log, which only you can read.'],
  ]
  return (
    <div className="vstack" style={{ maxWidth: 820 }}>
      {items.map(([t, d], i) => (
        <motion.div key={t} className="card hstack" style={{ alignItems: 'flex-start', gap: 14 }} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }}>
          <span style={{ width: 30, height: 30, borderRadius: '50%', background: 'color-mix(in srgb, var(--green) 20%, transparent)', color: 'var(--green)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
            <Icon name="check" size={17} stroke={3} />
          </span>
          <div>
            <b>{t}</b>
            <p className="muted" style={{ margin: '4px 0 0', lineHeight: 1.5, fontSize: 14.5 }}>
              {d}
            </p>
          </div>
        </motion.div>
      ))}
    </div>
  )
}
