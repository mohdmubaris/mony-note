import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useMemo, useState } from 'react'
import { Skel, Toggle } from '../../src/components/ui'
import { cleanPlan, DEFAULT_PLAN, type PlanConfig } from '../../src/lib/plan'
import type { EntitlementRow, Source } from './api'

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
function useFlash() {
  const [s, setS] = useState<string | null>(null)
  const node = (
    <AnimatePresence>
      {s && (
        <motion.div className="toast glass" style={{ position: 'fixed', right: 24, bottom: 24, zIndex: 300 }} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
          {s}
        </motion.div>
      )}
    </AnimatePresence>
  )
  return { node, flash: (t: string) => (setS(t), setTimeout(() => setS(null), 2400)) }
}
const https = (u: string) => !u || /^https:\/\/[^\s]+\.[^\s]+$/.test(u)
const dateText = (t?: number) => (t ? new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—')

/** Owner → Pro plan: the free trial, the price, the payment link, and who has Pro */
export function ProPlan({ src }: { src: Source }) {
  const cfg = useLoad(() => src.config())
  const users = useLoad(() => src.users())
  const ents = useLoad(() => src.entitlements())
  const [c, setC] = useState<PlanConfig | null>(null)
  const [q, setQ] = useState('')
  const { node, flash } = useFlash()
  useEffect(() => {
    if (cfg.data) setC(cleanPlan(cfg.data.plan ?? DEFAULT_PLAN))
  }, [cfg.data])

  const rows = useMemo(() => {
    const e = ents.data ?? {}
    const list = (users.data ?? []).map((u) => ({ u, e: e[u.uid] as EntitlementRow | undefined }))
    const s = q.trim().toLowerCase()
    return list.filter((x) => !s || `${x.u.name ?? ''} ${x.u.email ?? ''} ${x.u.uid}`.toLowerCase().includes(s)).slice(0, 200)
  }, [users.data, ents.data, q])

  if (!c) return cfg.err ? <div className="card auth-err">Couldn't load: {cfg.err}</div> : <Skel h={220} r={20} />
  const ok = https(c.checkoutUrl) && https(c.manageUrl)
  const live = c.enabled && !!c.checkoutUrl
  const save = async (x: PlanConfig) => {
    if (!https(x.checkoutUrl) || !https(x.manageUrl)) return flash('⚠️ Links must start with https://')
    setC(x)
    await src.saveConfig({ ...(cfg.data ?? {}), plan: x })
    flash('✅ Saved — apps update the next time they open')
  }
  const grant = async (uid: string, e: EntitlementRow | null) => {
    await src.setEntitlement(uid, e)
    ents.reload()
    flash(e ? '👑 Pro updated' : 'Pro removed')
  }
  const now = Date.now()
  const active = Object.values(ents.data ?? {}).filter((e) => e.lifetime || (e.proUntil ?? 0) > now).length

  return (
    <div className="vstack" style={{ maxWidth: 1040 }}>
      <div className="kpis">
        {[
          ['Status', live ? 'Live' : c.enabled ? 'Needs a payment link' : 'Off', live ? '🟢' : '⚪'],
          ['Price', `${c.price} / month · ${c.yearlyPrice} / year`, '💳'],
          ['Free plan', `No ads: ${c.adFreeDays} days / ${c.adFreeEntries} entries · Pro at ${c.limitEntries}`, '🎁'],
          ['Pro accounts', active, '👑'],
        ].map(([l, v, i], n) => (
          <motion.div key={String(l)} className="card kpi" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: n * 0.04 }}>
            <div className="hstack" style={{ justifyContent: 'space-between' }}>
              <span className="muted" style={{ fontSize: 13.5, fontWeight: 600 }}>{l}</span>
              <span style={{ fontSize: 18 }}>{i}</span>
            </div>
            <div className="kpi-v" style={{ fontSize: 20 }}>{v}</div>
          </motion.div>
        ))}
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="card">
          <div className="hstack" style={{ justifyContent: 'space-between' }}>
            <div>
              <b>👑 Pro plan</b>
              <div className="muted" style={{ fontSize: 13.5 }}>When live: no ads at first, then free with ads, and new entries need Pro after the entry limit. Nothing is ever locked or hidden.</div>
            </div>
            <Toggle on={c.enabled} onChange={(enabled) => save({ ...c, enabled })} />
          </div>
          <div className="field mt">
            <label>Web payment page (optional, https only — the phones use the App Store / Google Play)</label>
            <input className="input" type="url" placeholder="https://buy.stripe.com/..." value={c.checkoutUrl} onChange={(e) => setC({ ...c, checkoutUrl: e.target.value.trim() })} style={{ borderColor: https(c.checkoutUrl) ? undefined : 'var(--red)' }} />
            <span className="muted" style={{ fontSize: 12 }}>The app adds the account id as <code>client_reference_id</code>, so you can see who paid.</span>
          </div>
          <div className="field">
            <label>Manage / cancel page (optional)</label>
            <input className="input" type="url" placeholder="https://billing.stripe.com/p/login/..." value={c.manageUrl} onChange={(e) => setC({ ...c, manageUrl: e.target.value.trim() })} style={{ borderColor: https(c.manageUrl) ? undefined : 'var(--red)' }} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
            <div className="field">
              <label>Monthly price shown</label>
              <input className="input" maxLength={12} value={c.price} onChange={(e) => setC({ ...c, price: e.target.value })} />
            </div>
            <div className="field">
              <label>Yearly price shown</label>
              <input className="input" maxLength={12} value={c.yearlyPrice} onChange={(e) => setC({ ...c, yearlyPrice: e.target.value })} />
            </div>
            <div className="field">
              <label>No-ads days</label>
              <input className="input" type="number" min={0} max={3650} value={c.adFreeDays} onChange={(e) => setC({ ...c, adFreeDays: Math.max(0, Number(e.target.value) || 0) })} />
            </div>
            <div className="field">
              <label>No-ads entries</label>
              <input className="input" type="number" min={0} value={c.adFreeEntries} onChange={(e) => setC({ ...c, adFreeEntries: Math.max(0, Number(e.target.value) || 0) })} />
            </div>
            <div className="field">
              <label>Entry limit (then Pro is needed to add more)</label>
              <input className="input" type="number" min={1} value={c.limitEntries} onChange={(e) => setC({ ...c, limitEntries: Number(e.target.value) || 1000 })} />
            </div>
          </div>
          <p className="muted" style={{ fontSize: 13, margin: '0 0 12px', lineHeight: 1.5 }}>
            Monthly and yearly are sold in the iPhone and Android apps (App Store / Google Play, products <code>mony_pro_monthly</code> and <code>mony_pro_yearly</code>, RevenueCat entitlement <code>pro</code>); the stores show their own local prices. Pro for life can only be given here. Ads start at whichever no-ads limit comes first. The entry limit only applies once the store keys (or a web payment page) are set, so nobody hits it without a way to get Pro. Ad unit ids are set in the app build (VITE_ADMOB_* / VITE_ADSENSE_*). People who donated for “Pro for life” before 15 Dec 2026 keep it.
          </p>
          <button className="btn primary block" disabled={!ok} onClick={() => save(cleanPlan(c))}>
            Save
          </button>
        </div>

        <div className="card">
          <b>Who has Pro</b>
          <p className="muted" style={{ fontSize: 13, margin: '4px 0 10px', lineHeight: 1.5 }}>
            After a payment arrives (check your payment dashboard for the <code>client_reference_id</code>), give that account Pro here. It shows in their app within a minute.
          </p>
          <input className="input" placeholder="Search name, email or account id" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="vstack" style={{ gap: 6, marginTop: 10, maxHeight: 520, overflowY: 'auto' }}>
            {!users.data && <Skel h={120} r={14} />}
            {rows.map(({ u, e }) => {
              const on = !!e && (e.lifetime || (e.proUntil ?? 0) > now)
              const base = Math.max(now, e?.proUntil ?? 0)
              return (
                <div key={u.uid} className="card" style={{ padding: 10, background: 'var(--card-2)' }}>
                  <div className="hstack" style={{ justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      <b style={{ fontSize: 14 }}>{u.name || u.email || u.uid}</b>
                      <div className="muted" style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {u.email ?? ''} · <code>{u.uid}</code>
                      </div>
                    </div>
                    <span style={{ fontSize: 12.5, fontWeight: 700, color: on ? '#e0a800' : 'var(--text-2)', whiteSpace: 'nowrap' }}>{e?.lifetime ? '👑 For life' : on ? `👑 until ${dateText(e?.proUntil)}` : 'Trial / free'}</span>
                  </div>
                  <div className="hstack" style={{ gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                    <button className="btn sm" onClick={() => grant(u.uid, { proUntil: base + 31 * DAY })}>+1 month</button>
                    <button className="btn sm" onClick={() => grant(u.uid, { proUntil: base + 365 * DAY })}>+1 year</button>
                    <button className="btn sm" onClick={() => grant(u.uid, { lifetime: true })}>For life</button>
                    {on && (
                      <button className="btn sm danger" onClick={() => grant(u.uid, null)}>
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
      {node}
    </div>
  )
}
