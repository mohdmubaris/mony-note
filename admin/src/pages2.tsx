import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useMemo, useState } from 'react'
import { Icon } from '../../src/components/Icon'
import { confirmDialog, Sheet, Skel, Toggle } from '../../src/components/ui'
import { applyRule, parseMessage } from '../../src/lib/parser'
import type { Campaign, DonationConfig, ParserRule, ReportsConfig, Source } from './api'

const DAY = 86400000
function useLoad<T>(fn: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [n, setN] = useState(0)
  useEffect(() => {
    fn()
      .then(setData)
      .catch((e) => setErr((e as Error).message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n])
  return { data, err, reload: () => setN((x) => x + 1) }
}
const Loading = () => <Skel h={220} r={20} />
const Err = ({ m }: { m: string }) => <div className="card auth-err">Couldn't load: {m}</div>
function Saved({ show, text = '✅ Saved' }: { show: boolean; text?: string }) {
  return <AnimatePresence>{show && <motion.div className="toast glass" style={{ position: 'fixed', right: 24, bottom: 24, zIndex: 300 }} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>{text}</motion.div>}</AnimatePresence>
}
function useFlash() {
  const [s, setS] = useState<string | null>(null)
  return { node: <Saved show={!!s} text={s ?? ''} />, flash: (t: string) => (setS(t), setTimeout(() => setS(null), 2200)) }
}

// ───────────────────────── SMS / email formats ─────────────────────────
export function SmsFormats({ src }: { src: Source }) {
  const { data, err, reload } = useLoad(() => src.parserRules())
  const [edit, setEdit] = useState<ParserRule | null>(null)
  const [sample, setSample] = useState('')
  if (!data) return err ? <Err m={err} /> : <Loading />
  const builtIn = sample ? parseMessage(sample, []) : null
  const matched = sample ? data.filter((r) => r.active).map((r) => ({ r, hit: applyRule(sample.replace(/\s+/g, ' '), r) })).find((x) => x.hit) : null
  return (
    <div className="vstack" style={{ maxWidth: 980 }}>
      <div className="card">
        <b>🧪 Test a message</b>
        <p className="muted" style={{ fontSize: 14, margin: '4px 0 10px' }}>
          Paste a real bank SMS or email (remove personal numbers) to see how the app reads it.
        </p>
        <textarea className="input" rows={3} value={sample} onChange={(e) => setSample(e.target.value)} placeholder="Purchase of AED 45.50 with card ending 1234 at CARREFOUR on 25/11…" />
        {sample && (
          <div className="grid-2 mt">
            <Result title={matched ? `Your rule: ${matched.r.name}` : 'Your rules: no match'} p={matched?.hit ?? null} ok={!!matched} />
            <Result title="Built-in detection" p={builtIn?.amount != null ? builtIn : null} ok={builtIn?.amount != null} />
          </div>
        )}
      </div>
      <div className="toolbar">
        <p className="muted" style={{ margin: 0 }}>
          Rules are checked first, before built-in detection. Phones download them automatically — no app update needed.
        </p>
        <button className="btn primary sm" onClick={() => setEdit({ name: '', match: '', pattern: '', type: 'expense', active: true })}>
          <Icon name="plus" size={18} /> New format
        </button>
      </div>
      <div className="list">
        {data.map((r) => (
          <button key={r.id} className="row" onClick={() => setEdit(r)} style={{ opacity: r.active ? 1 : 0.5 }}>
            <span className="ico">🏦</span>
            <div className="main">
              <div className="title">{r.name}</div>
              <div className="sub" style={{ fontFamily: 'ui-monospace, monospace' }}>
                contains “{r.match}” · {r.type}
              </div>
            </div>
            <span className="tag" style={{ '--c': r.active ? 'var(--green)' : 'var(--text-2)' } as React.CSSProperties}>
              {r.active ? 'live' : 'off'}
            </span>
          </button>
        ))}
        {!data.length && <div className="muted center" style={{ padding: 24 }}>No custom formats yet — the built-in parser handles most banks.</div>}
      </div>
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit format' : 'New format'} full>
        {edit && (
          <RuleForm
            rule={edit}
            sample={sample}
            onSave={async (r) => (await src.saveParserRule(r), setEdit(null), reload())}
            onDelete={
              edit.id
                ? async () => {
                    if (await confirmDialog({ title: 'Delete this format?', ok: 'Delete', danger: true })) {
                      await src.deleteParserRule(edit.id!)
                      setEdit(null)
                      reload()
                    }
                  }
                : undefined
            }
          />
        )}
      </Sheet>
    </div>
  )
}

function Result({ title, p, ok }: { title: string; p: ReturnType<typeof parseMessage> | null; ok: boolean }) {
  return (
    <div className="card" style={{ background: 'var(--card-2)' }}>
      <div className="hstack" style={{ gap: 8, marginBottom: 6 }}>
        <span style={{ color: ok ? 'var(--green)' : 'var(--red)' }}>{ok ? '✔' : '✖'}</span>
        <b style={{ fontSize: 14 }}>{title}</b>
      </div>
      {p ? (
        <div className="muted" style={{ fontSize: 13.5, lineHeight: 1.6 }}>
          {p.type} · <b style={{ color: 'var(--text)' }}>{p.currency} {p.amount}</b>
          <br />
          merchant: {p.merchant ?? '—'} · card: {p.mask ?? '—'} · balance: {p.balance ?? '—'}
        </div>
      ) : (
        <div className="muted" style={{ fontSize: 13.5 }}>Not detected</div>
      )}
    </div>
  )
}

function RuleForm({ rule, sample, onSave, onDelete }: { rule: ParserRule; sample: string; onSave: (r: ParserRule) => Promise<void>; onDelete?: () => void }) {
  const [r, setR] = useState(rule)
  const [test, setTest] = useState(sample)
  const valid = useMemo(() => {
    try {
      new RegExp(r.pattern)
      return r.pattern.includes('(?<amount>')
    } catch {
      return false
    }
  }, [r.pattern])
  const hit = test && valid ? applyRule(test.replace(/\s+/g, ' '), r) : null
  return (
    <>
      <div className="grid-2">
        <div className="field">
          <label>Name</label>
          <input className="input" placeholder="ADCB card purchase" value={r.name} onChange={(e) => setR({ ...r, name: e.target.value })} />
        </div>
        <div className="field">
          <label>Message contains</label>
          <input className="input" placeholder="ADCB" value={r.match} onChange={(e) => setR({ ...r, match: e.target.value })} />
        </div>
      </div>
      <div className="field">
        <label>Pattern (regular expression with named groups)</label>
        <textarea className="input" rows={3} style={{ fontFamily: 'ui-monospace, monospace', fontSize: 14 }} value={r.pattern} onChange={(e) => setR({ ...r, pattern: e.target.value })} placeholder="AED\s?(?<amount>[\d,.]+).*?at (?<merchant>[A-Z ]+)" />
        <div className="muted" style={{ fontSize: 12.5 }}>
          Required: <code>(?&lt;amount&gt;…)</code> · optional: <code>currency</code>, <code>merchant</code>, <code>card</code>, <code>balance</code>
          {!valid && r.pattern && <span style={{ color: 'var(--red)' }}> · invalid or missing amount group</span>}
        </div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label>Type</label>
          <select className="input" value={r.type} onChange={(e) => setR({ ...r, type: e.target.value as ParserRule['type'] })}>
            <option value="expense">Expense</option>
            <option value="income">Income</option>
            <option value="withdrawal">Withdrawal (ATM)</option>
            <option value="deposit">Deposit / refund</option>
          </select>
        </div>
        <div className="field">
          <label>Default currency</label>
          <input className="input" placeholder="AED" maxLength={3} value={r.currency ?? ''} onChange={(e) => setR({ ...r, currency: e.target.value.toUpperCase() })} />
        </div>
      </div>
      <div className="field">
        <label>Test message</label>
        <textarea className="input" rows={2} value={test} onChange={(e) => setTest(e.target.value)} />
        {test && <div style={{ fontSize: 13.5, fontWeight: 600, color: hit ? 'var(--green)' : 'var(--red)' }}>{hit ? `✔ ${hit.type} ${hit.currency ?? ''} ${hit.amount} · ${hit.merchant ?? 'no merchant'} · card ${hit.mask ?? '—'}` : '✖ No match'}</div>}
      </div>
      <div className="list mb">
        <div className="row">
          <div className="main">
            <div className="title">Live</div>
            <div className="sub">Phones start using it on next open</div>
          </div>
          <Toggle on={r.active} onChange={(active) => setR({ ...r, active })} />
        </div>
      </div>
      <button className="btn primary block" disabled={!valid || !r.name} onClick={() => onSave(r)}>
        Save format
      </button>
      {onDelete && (
        <button className="btn danger block mt" onClick={onDelete}>
          Delete
        </button>
      )}
    </>
  )
}

// ───────────────────────── Push notifications ─────────────────────────
export function Push({ src }: { src: Source }) {
  const { data, err, reload } = useLoad(() => src.campaigns())
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [platform, setPlatform] = useState('')
  const [inactive, setInactive] = useState(0)
  const [busy, setBusy] = useState(false)
  const { node, flash } = useFlash()
  const send = async () => {
    if (!(await confirmDialog({ title: 'Send this notification?', text: `“${title}” will be sent to ${platform || 'all platforms'}${inactive ? `, users inactive ${inactive}+ days` : ''}.`, ok: 'Send' }))) return
    setBusy(true)
    try {
      const r = await src.sendPush(title, body, { platform: platform || undefined, inactiveDays: inactive || undefined })
      flash(`📨 Sent to ${r.sent} of ${r.targeted} devices`)
      setTitle('')
      setBody('')
      reload()
    } catch (e) {
      flash('⚠️ ' + (e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <div className="card">
        <b>New notification</b>
        <div className="field mt">
          <label>Title</label>
          <input className="input" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="New: home-screen widgets 🎉" />
        </div>
        <div className="field">
          <label>Message</label>
          <textarea className="input" rows={3} maxLength={240} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Add Money Note to your home screen and see today's safe-to-spend at a glance." />
        </div>
        <div className="grid-2">
          <div className="field">
            <label>Platform</label>
            <select className="input" value={platform} onChange={(e) => setPlatform(e.target.value)}>
              <option value="">All</option>
              <option value="ios">iOS</option>
              <option value="android">Android</option>
              <option value="web">Web</option>
              <option value="desktop">Desktop</option>
            </select>
          </div>
          <div className="field">
            <label>Audience</label>
            <select className="input" value={inactive} onChange={(e) => setInactive(Number(e.target.value))}>
              <option value={0}>Everyone</option>
              <option value={7}>Inactive 7+ days</option>
              <option value={14}>Inactive 14+ days</option>
              <option value={30}>Inactive 30+ days</option>
            </select>
          </div>
        </div>
        {(title || body) && (
          <div className="glass" style={{ borderRadius: 18, padding: 12, display: 'flex', gap: 10, marginBottom: 14, boxShadow: 'none' }}>
            <img src="/icon-192.png" width={36} height={36} style={{ borderRadius: 9 }} alt="" />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 14 }}>{title || 'Title'}</div>
              <div className="muted" style={{ fontSize: 13.5 }}>{body || 'Message'}</div>
            </div>
          </div>
        )}
        <button className="btn primary block" disabled={busy || !title.trim() || !body.trim()} onClick={send}>
          {busy ? 'Sending…' : 'Send notification'}
        </button>
      </div>
      <div className="card">
        <b>History</b>
        {!data ? (
          err ? <Err m={err} /> : <Skel h={120} />
        ) : (
          <div className="vstack" style={{ marginTop: 10 }}>
            {data.map((c: Campaign) => (
              <div key={c.id} style={{ borderBottom: '1px solid var(--sep)', paddingBottom: 10 }}>
                <div className="hstack" style={{ justifyContent: 'space-between' }}>
                  <b style={{ fontSize: 14.5 }}>{c.title}</b>
                  <span className="muted" style={{ fontSize: 12 }}>
                    {new Date(c.at).toLocaleDateString()}
                  </span>
                </div>
                <div className="muted" style={{ fontSize: 13.5 }}>{c.body}</div>
                <div style={{ fontSize: 12.5, marginTop: 4 }}>
                  ✅ {c.sent} delivered · ⚠️ {c.failed} failed · 🎯 {c.segment.platform ?? 'all'}{c.segment.inactiveDays ? ` · inactive ${c.segment.inactiveDays}d+` : ''}
                </div>
              </div>
            ))}
            {!data.length && <div className="muted">Nothing sent yet.</div>}
          </div>
        )}
      </div>
      {node}
    </div>
  )
}

// ───────────────────────── Donations (the app is free) ─────────────────────────
const DONATION_DEFAULT: DonationConfig = {
  enabled: true,
  url: '',
  title: 'Keep Money Note free',
  message: 'Money Note is free, private and has no ads. If it helps you, a small donation keeps it growing for everyone.',
  button: 'Donate',
  everyDays: 30,
  minDays: 7,
  minTx: 20,
}

export function Donations({ src }: { src: Source }) {
  const cfg = useLoad(() => src.config())
  const clicks = useLoad(() => src.donationClicks())
  const [c, setC] = useState<DonationConfig | null>(null)
  const { node, flash } = useFlash()
  useEffect(() => {
    if (cfg.data) setC({ ...DONATION_DEFAULT, ...(cfg.data.donation ?? {}) })
  }, [cfg.data])
  if (!c) return cfg.err ? <Err m={cfg.err} /> : <Loading />
  const urlOk = !c.url || /^https:\/\/[^\s]+\.[^\s]+$/.test(c.url)
  const save = async (x: DonationConfig) => {
    if (x.url && !/^https:\/\/[^\s]+\.[^\s]+$/.test(x.url)) return flash('⚠️ The link must start with https://')
    setC(x)
    await src.saveConfig({ ...(cfg.data ?? {}), donation: x })
    flash('✅ Donation settings saved — apps update on next open')
  }
  const now = Date.now()
  const list = clicks.data ?? []
  const c30 = list.filter((x) => now - x.at < 30 * DAY)
  const byDay = Array.from({ length: 30 }, (_, i) => {
    const s = new Date(now - (29 - i) * DAY)
    s.setHours(0, 0, 0, 0)
    return list.filter((x) => x.at >= s.getTime() && x.at < s.getTime() + DAY).length
  })
  const max = Math.max(1, ...byDay)
  return (
    <div className="vstack" style={{ maxWidth: 980 }}>
      <div className="kpis">
        {[
          ['Donate taps (30d)', c30.length, '❤️'],
          ['From the prompt', c30.filter((x) => x.source === 'prompt').length, '🙏'],
          ['From the menu', c30.filter((x) => x.source === 'menu').length, '📋'],
          ['All time', list.length, '✨'],
        ].map(([l, v, i], n) => (
          <motion.div key={String(l)} className="card kpi" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: n * 0.04 }}>
            <div className="hstack" style={{ justifyContent: 'space-between' }}>
              <span className="muted" style={{ fontSize: 13.5, fontWeight: 600 }}>{l}</span>
              <span style={{ fontSize: 18 }}>{i}</span>
            </div>
            <div className="kpi-v num">{v}</div>
          </motion.div>
        ))}
      </div>
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="card">
          <div className="hstack" style={{ justifyContent: 'space-between' }}>
            <div>
              <b>❤️ Donations</b>
              <div className="muted" style={{ fontSize: 13.5 }}>{c.enabled && c.url ? 'Live in the apps' : c.url ? 'Off' : 'Add your donation link to go live'}</div>
            </div>
            <Toggle on={c.enabled} onChange={(enabled) => save({ ...c, enabled })} />
          </div>
          <div className="field mt">
            <label>Donation page link (https only)</label>
            <input className="input" type="url" placeholder="https://www.buymeacoffee.com/yourname" value={c.url} onChange={(e) => setC({ ...c, url: e.target.value.trim() })} style={{ borderColor: urlOk ? undefined : 'var(--red)' }} />
            {!urlOk && <span style={{ color: 'var(--red)', fontSize: 12.5 }}>Must be a secure link starting with https://</span>}
          </div>
          <div className="field">
            <label>Title</label>
            <input className="input" maxLength={50} value={c.title} onChange={(e) => setC({ ...c, title: e.target.value })} />
          </div>
          <div className="field">
            <label>Message</label>
            <textarea className="input" rows={3} maxLength={240} value={c.message} onChange={(e) => setC({ ...c, message: e.target.value })} />
          </div>
          <div className="field">
            <label>Button text</label>
            <input className="input" maxLength={24} value={c.button} onChange={(e) => setC({ ...c, button: e.target.value })} />
          </div>
          <div className="section-title sm" style={{ margin: '6px 4px 8px' }}>When to ask automatically</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
            <div className="field">
              <label>Every (days)</label>
              <input className="input" type="number" min={7} max={365} value={c.everyDays} onChange={(e) => setC({ ...c, everyDays: Math.max(7, Number(e.target.value) || 30) })} />
            </div>
            <div className="field">
              <label>After using (days)</label>
              <input className="input" type="number" min={1} max={90} value={c.minDays} onChange={(e) => setC({ ...c, minDays: Math.max(1, Number(e.target.value) || 7) })} />
            </div>
            <div className="field">
              <label>And recorded (items)</label>
              <input className="input" type="number" min={1} max={500} value={c.minTx} onChange={(e) => setC({ ...c, minTx: Math.max(1, Number(e.target.value) || 20) })} />
            </div>
          </div>
          <p className="muted" style={{ fontSize: 13, margin: '0 0 12px', lineHeight: 1.5 }}>
            Shown only right after someone saves a transaction. Users can choose “Maybe later”, “I already donated” (pauses 6 months) or “Don't ask again”.
          </p>
          <button className="btn primary block" disabled={!urlOk} onClick={() => save(c)}>
            Save
          </button>
        </div>
        <div className="vstack">
          <div className="card center" style={{ background: 'linear-gradient(160deg, color-mix(in srgb, var(--brand-1) 30%, var(--card)), color-mix(in srgb, var(--brand-2) 22%, var(--card)))' }}>
            <div className="muted" style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.05em' }}>PREVIEW</div>
            <div style={{ fontSize: 46, marginTop: 6 }}>🙏</div>
            <h3 style={{ margin: '4px 0 6px' }}>{c.title}</h3>
            <p className="muted" style={{ margin: '0 0 14px', fontSize: 14, lineHeight: 1.5 }}>{c.message}</p>
            <div className="btn block" style={{ color: '#fff', background: 'linear-gradient(135deg, var(--brand-1), var(--brand-2))' }}>❤️ {c.button}</div>
            <div className="grid-2 mt">
              <div className="btn sm">Maybe later</div>
              <div className="btn sm">I already donated</div>
            </div>
          </div>
          <div className="card">
            <b>Taps, last 30 days</b>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(30, 1fr)', gap: 3, height: 90, alignItems: 'end', marginTop: 12 }}>
              {byDay.map((v, i) => (
                <motion.i key={i} initial={{ height: 0 }} animate={{ height: `${(v / max) * 100}%` }} transition={{ delay: i * 0.01 }} style={{ minHeight: 2, borderRadius: 3, background: 'linear-gradient(to top, var(--brand-1), var(--brand-2))' }} />
              ))}
            </div>
            <p className="muted" style={{ fontSize: 12.5, margin: '10px 0 0' }}>Counts taps on the Donate button (anonymous). Actual donations are shown on your donation website.</p>
          </div>
        </div>
      </div>
      {node}
    </div>
  )
}

// ───────────────────────── Privacy requests ─────────────────────────
export function PrivacyRequests({ src }: { src: Source }) {
  const { data, err } = useLoad(() => src.privacyRequests())
  if (!data) return err ? <Err m={err} /> : <Loading />
  const ex = data.filter((r) => r.type === 'export').length
  const del = data.filter((r) => r.type === 'delete').length
  return (
    <div className="vstack" style={{ maxWidth: 900 }}>
      <div className="kpis">
        <div className="card kpi">
          <span className="muted" style={{ fontSize: 13.5, fontWeight: 600 }}>Data downloads</span>
          <div className="kpi-v">{ex}</div>
        </div>
        <div className="card kpi">
          <span className="muted" style={{ fontSize: 13.5, fontWeight: 600 }}>Account deletions</span>
          <div className="kpi-v">{del}</div>
        </div>
        <div className="card kpi">
          <span className="muted" style={{ fontSize: 13.5, fontWeight: 600 }}>Pending</span>
          <div className="kpi-v">{data.filter((r) => r.status !== 'done').length}</div>
          <div className="muted" style={{ fontSize: 13 }}>Self-service: handled instantly</div>
        </div>
      </div>
      <div className="card flush table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Request</th>
              <th>User</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {data.map((r) => (
              <tr key={r.id}>
                <td>{new Date(r.at).toLocaleString()}</td>
                <td>{r.type === 'export' ? '📦 Download data' : '🗑️ Delete account'}</td>
                <td className="muted">{r.uid === 'deleted' ? '(deleted user)' : r.uid.slice(0, 10) + '…'}</td>
                <td>
                  <span className="tag" style={{ '--c': r.status === 'done' ? 'var(--green)' : 'var(--orange)' } as React.CSSProperties}>{r.status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!data.length && <div className="muted center" style={{ padding: 24 }}>No requests yet.</div>}
      </div>
      <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.5 }}>
        Users can download or delete their data themselves from Privacy settings. Deletions remove the account, encrypted cloud backup, profile and push tokens immediately; this log keeps no personal data. Keeps you aligned with the UAE PDPL and GDPR.
      </p>
    </div>
  )
}

// ───────────────────────── Security extras: 2-step verification + weekly report ─────────────────────────
export function MfaCard({ src, onEnrolled }: { src: Source; onEnrolled?: () => void }) {
  const [on, setOn] = useState<boolean | null>(null)
  const [setup, setSetup] = useState<{ qr: string; secret: string; finish: (c: string) => Promise<void> } | null>(null)
  const [code, setCode] = useState('')
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    src.mfaEnrolled().then(setOn)
  }, [src])
  return (
    <div className="card" style={{ border: on ? undefined : '1px solid color-mix(in srgb, var(--orange) 50%, transparent)' }}>
      <div className="hstack" style={{ justifyContent: 'space-between', gap: 12 }}>
        <div>
          <b>🔐 2-step verification</b>
          <div className="muted" style={{ fontSize: 14, marginTop: 2 }}>
            {on ? 'On — an authenticator code is required at sign-in.' : 'Off — strongly recommended for admin accounts.'}
          </div>
        </div>
        {on === false && (
          <button
            className="btn primary sm"
            onClick={async () => {
              setErr(null)
              try {
                setSetup(await src.startMfa())
              } catch (e) {
                setErr((e as Error).message)
              }
            }}
          >
            Set up
          </button>
        )}
        {on && <span className="tag" style={{ '--c': 'var(--green)' } as React.CSSProperties}>enabled</span>}
      </div>
      {err && <div className="auth-err mt">{err}</div>}
      <Sheet open={!!setup} onClose={() => setSetup(null)} title="Authenticator app">
        {setup && (
          <div className="center">
            <p className="muted" style={{ marginTop: 0, lineHeight: 1.5 }}>Scan with Google Authenticator, Microsoft Authenticator or 1Password, then enter the 6-digit code.</p>
            <img src={setup.qr} alt="QR code for authenticator app" width={200} height={200} style={{ borderRadius: 14, background: '#fff', padding: 8 }} />
            <div className="muted" style={{ fontSize: 12.5, margin: '8px 0 14px', fontFamily: 'ui-monospace, monospace', wordBreak: 'break-all' }}>{setup.secret}</div>
            <input className="input num center" inputMode="numeric" maxLength={6} placeholder="123456" style={{ fontSize: 26, letterSpacing: '0.4em', height: 60 }} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
            {err && <div className="auth-err mt">{err}</div>}
            <button
              className="btn primary block mt"
              disabled={code.length !== 6}
              onClick={async () => {
                setErr(null)
                try {
                  await setup.finish(code)
                  setOn(true)
                  setSetup(null)
                  onEnrolled?.() // sign in again so the session carries the second factor
                } catch (e) {
                  setErr((e as Error).message || 'Wrong code, try again.')
                }
              }}
            >
              Turn on
            </button>
          </div>
        )}
      </Sheet>
    </div>
  )
}

export function ReportsCard({ src }: { src: Source }) {
  const { data } = useLoad(() => src.reports())
  const [r, setR] = useState<ReportsConfig | null>(null)
  const { node, flash } = useFlash()
  useEffect(() => setR(data), [data])
  if (!r) return <Skel h={120} r={20} />
  const save = async (x: ReportsConfig) => {
    setR(x)
    await src.saveReports(x)
    flash('✅ Saved')
  }
  return (
    <div className="card">
      <div className="hstack" style={{ justifyContent: 'space-between' }}>
        <div>
          <b>📧 Weekly e-mail report</b>
          <div className="muted" style={{ fontSize: 14, marginTop: 2 }}>Every Monday 8:00 (Dubai): users, activity, errors, ratings, donation taps.</div>
        </div>
        <Toggle on={r.weekly} onChange={(weekly) => save({ ...r, weekly })} />
      </div>
      <div className="hstack mt" style={{ gap: 8, flexWrap: 'wrap' }}>
        <input className="input grow" type="email" placeholder="Send to (default: owner e-mail)" value={r.to} onChange={(e) => setR({ ...r, to: e.target.value })} onBlur={() => save(r)} style={{ minWidth: 220 }} />
        <button
          className="btn sm"
          onClick={async () => {
            try {
              await src.sendReportNow()
              flash('📨 Report sent')
            } catch (e) {
              flash('⚠️ ' + (e as Error).message)
            }
          }}
        >
          Send now
        </button>
      </div>
      {node}
    </div>
  )
}
