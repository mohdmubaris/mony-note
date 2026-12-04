import { motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { Row, Screen } from '../components/ui'
import { setSetting } from '../db'
import { checkoutLink, openExternal, planConfig, refreshEntitlement, trialText, type PlanConfig, type PlanState } from '../lib/plan'
import { buy, canBuyInApp, refreshStoreEntitlement, restore, storePlans, type StorePlan, type StorePlanId } from '../lib/iap'
import { Capacitor } from '@capacitor/core'
import { useUI, type AppData } from '../store'
import { Spinner } from './Auth'
import type { Session } from './Profile'

const INCLUDED: { e: string; t: string; s: string }[] = [
  { e: '♾️', t: 'Unlimited entries', s: 'Record as much as you like' },
  { e: '🚫', t: 'No ads', s: 'Anywhere in the app' },
  { e: '📱', t: 'All your devices', s: 'iPhone, Android, Windows and the web, in sync' },
  { e: '⚡', t: 'Every feature', s: 'Smart Capture, budgets, friends, bills, widgets' },
  { e: '🔐', t: 'Private, no ads', s: 'Your data is never sold' },
]

const dateText = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })

/** What the plan is right now, in one line */
export function planLine(p: PlanState, cfg: PlanConfig) {
  if (p.status === 'pro') return p.lifetime ? 'Pro for life. Thank you!' : `Pro · paid until ${dateText(p.proUntil ?? Date.now())}`
  if (p.status === 'locked') return `Free · ${cfg.limitEntries} entries used. Get Pro to add more`
  if (p.status === 'ads') return `Free with ads · ${p.enforced ? `${p.limitLeft} entries left` : 'unlimited entries for now'}`
  return `Free · ${trialText(p)}`
}

/** Get Pro: Monthly / Yearly in the App Store or Google Play (phones), or "use your phone" on the website & Windows.
 *  Pro for life is never sold — only given from the admin dashboard. Shared by the Pro screen and the lock screen. */
function Subscribe({ plan, cfg, session, onChanged }: { plan: PlanState; cfg: PlanConfig; session: Session | null | undefined; onChanged?: () => void }) {
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [plans, setPlans] = useState<StorePlan[] | null>(null)
  const [pick, setPick] = useState<StorePlanId>('yearly')
  const waiting = useRef(false)
  const isAccount = session?.mode === 'account'
  const uid = isAccount ? (session?.uid ?? null) : null
  const inApp = canBuyInApp()
  const webPay = cfg.enabled && !!cfg.checkoutUrl && Capacitor.getPlatform() !== 'ios'

  useEffect(() => {
    if (inApp && plan.status !== 'pro') storePlans(uid).then(setPlans).catch(() => setPlans([]))
  }, [inApp, uid, plan.status])

  const check = async (quiet = false) => {
    setBusy('check')
    const [e, s] = await Promise.all([refreshEntitlement(), refreshStoreEntitlement(uid)])
    setBusy(null)
    const on = [e, s].some((x) => !!x && (x.lifetime || (x.proUntil ?? 0) > Date.now()))
    if (on) onChanged?.()
    else if (!quiet) setMsg('No active subscription found for this account yet. It can take a minute to arrive.')
    return on
  }
  // coming back from the web payment page: look a few times
  useEffect(() => {
    let timers: ReturnType<typeof setTimeout>[] = []
    const back = () => {
      if (document.visibilityState !== 'visible' || !waiting.current) return
      waiting.current = false
      timers = [1000, 6000, 15000, 30000].map((ms) => setTimeout(() => check(true), ms))
    }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('focus', back)
    return () => (document.removeEventListener('visibilitychange', back), window.removeEventListener('focus', back), timers.forEach(clearTimeout))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const buyInApp = async () => {
    const p = plans?.find((x) => x.id === pick)
    if (!p) return
    setMsg(null)
    setBusy('buy')
    try {
      const e = await buy(p, uid)
      if (e) onChanged?.()
    } catch (err) {
      setMsg((err as Error).message || 'The store could not finish the purchase. Please try again.')
    } finally {
      setBusy(null)
    }
  }
  const restoreBuys = async () => {
    setBusy('restore')
    setMsg(null)
    const e = await restore(uid).catch(() => null)
    setBusy(null)
    if (e) onChanged?.()
    else setMsg('No Money Note Pro purchase found for this Apple ID / Google account.')
  }
  const payOnWeb = async () => {
    setMsg(null)
    if (!isAccount) return void (await setSetting('session', null)) // Pro belongs to an account: sign in first
    setBusy('web')
    const url = await checkoutLink().catch(() => null)
    setBusy(null)
    if (!url) return setMsg('The payment page is not available right now. Please try again later.')
    waiting.current = true
    openExternal(url)
  }

  if (plan.status === 'pro')
    return plan.lifetime ? null : (
      <p className="note center">
        {inApp ? 'Manage or cancel any time in your phone settings → your name / Google Play → Subscriptions.' : cfg.manageUrl ? '' : 'Manage it from the store where you subscribed.'}
        {!inApp && cfg.manageUrl && (
          <button className="btn block mt" onClick={() => openExternal(cfg.manageUrl)}>
            Manage or cancel subscription
          </button>
        )}
      </p>
    )

  // ── iPhone / Android: buy in the store ──
  if (inApp)
    return (
      <>
        <div className="pro-plans">
          {(plans ?? []).map((p) => (
            <motion.button key={p.id} whileTap={{ scale: 0.97 }} className={`pro-plan${pick === p.id ? ' on' : ''}`} onClick={() => setPick(p.id)}>
              {p.id === 'yearly' && <span className="pro-save">Best value</span>}
              <b>{p.id === 'monthly' ? 'Monthly' : 'Yearly'}</b>
              <span>{p.label}</span>
            </motion.button>
          ))}
          {plans === null && <div className="muted center" style={{ gridColumn: '1 / -1', padding: 14 }}>Loading prices…</div>}
          {plans?.length === 0 && <div className="muted center" style={{ gridColumn: '1 / -1', padding: 14 }}>The store is not available right now. Please try again later.</div>}
        </div>
        <motion.button whileTap={{ scale: 0.97 }} className="btn block mt pro-buy" disabled={!plans?.length || !!busy} onClick={buyInApp}>
          {busy === 'buy' ? <Spinner /> : `👑 Get Pro · ${plans?.find((x) => x.id === pick)?.label ?? ''}`}
        </motion.button>
        <p className="note center">Paid through your {Capacitor.getPlatform() === 'ios' ? 'Apple ID' : 'Google Play account'}. Renews automatically until you cancel; cancel any time in your phone settings.</p>
        <button className="btn block" disabled={!!busy} onClick={restoreBuys}>
          {busy === 'restore' ? <Spinner /> : 'Restore purchases'}
        </button>
        {!isAccount && <p className="note center">Sign in with an account to use Pro on your other devices too.</p>}
        {msg && <div className="auth-err mt">{msg}</div>}
      </>
    )

  // ── website / Windows: subscriptions are bought in the phone app ──
  return (
    <>
      <div className="card mt" style={{ lineHeight: 1.55 }}>
        <b>📱 Get Pro in the Money Note app</b>
        <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
          Subscribe in the iPhone or Android app ({cfg.price} / month or {cfg.yearlyPrice} / year), signed in with {isAccount ? 'this same account' : 'your account'}. Pro then unlocks here too.
        </p>
      </div>
      {webPay && (
        <motion.button whileTap={{ scale: 0.97 }} className="btn block mt pro-buy" disabled={!!busy} onClick={payOnWeb}>
          {busy === 'web' ? <Spinner /> : isAccount ? `👑 Or pay here · ${cfg.price} / month` : 'Sign in to get Pro'}
        </motion.button>
      )}
      {isAccount ? (
        <button className="btn block mt" disabled={!!busy} onClick={() => check()}>
          {busy === 'check' ? <Spinner /> : 'I already subscribed · check again'}
        </button>
      ) : (
        <button className="btn block mt" onClick={() => setSetting('session', null)}>
          Sign in
        </button>
      )}
      {msg && <div className="auth-err mt">{msg}</div>}
    </>
  )
}

function Included() {
  return (
    <div className="pro-perks">
      {INCLUDED.map((p) => (
        <div key={p.t} className="hstack" style={{ gap: 10 }}>
          <span style={{ fontSize: 20 }}>{p.e}</span>
          <span>
            <b>{p.t}</b>
            <span className="muted"> · {p.s}</span>
          </span>
        </div>
      ))}
    </div>
  )
}

// ───────────────────────── More → Money Note Pro ─────────────────────────
export function ProScreen({ d, plan }: { d: AppData; plan: PlanState }) {
  const { push, toast } = useUI()
  const cfg = planConfig()
  const session = d.settings.session as Session | null | undefined
  const pro = plan.status === 'pro'
  const usedDays = cfg.adFreeDays ? Math.min(1, Math.max(0, 1 - plan.daysLeft / cfg.adFreeDays)) : 1
  const usedEntries = cfg.adFreeEntries ? Math.min(1, plan.entries / cfg.adFreeEntries) : 1
  const usedLimit = Math.min(1, plan.entries / cfg.limitEntries)
  return (
    <Screen title="Money Note Pro" back pushed>
      <motion.div className={`card pro-card${pro ? ' on' : ''}`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <div className="hstack" style={{ gap: 12, marginBottom: 12 }}>
          <motion.span className="pro-crown" animate={{ rotate: [0, -8, 8, 0] }} transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}>
            👑
          </motion.span>
          <div className="grow">
            <div style={{ fontSize: 19, fontWeight: 800 }}>{pro ? 'You are Pro' : 'Money Note Pro'}</div>
            <div className="muted" style={{ fontSize: 14 }}>{planLine(plan, cfg)}</div>
          </div>
        </div>
        <Included />
      </motion.div>

      {!pro && (
        <div className="card mt">
          <b>Your free plan</b>
          <p className="muted" style={{ margin: '4px 0 12px', fontSize: 14, lineHeight: 1.5 }}>
            No ads for your first {cfg.adFreeEntries} entries or {cfg.adFreeDays} days, whichever comes first. After that Money Note stays free with ads. From {cfg.limitEntries} entries, Pro is needed to add more. You can always open, edit and export everything you have.
          </p>
          {plan.status === 'trial' ? (
            <>
              <Meter label="No-ads days" text={`${plan.daysLeft} of ${cfg.adFreeDays} left`} used={usedDays} />
              <Meter label="No-ads entries" text={`${plan.entriesLeft} of ${cfg.adFreeEntries} left`} used={usedEntries} />
            </>
          ) : null}
          <Meter label="Free entries" text={`${plan.entries} of ${cfg.limitEntries}`} used={usedLimit} />
        </div>
      )}

      <Subscribe plan={plan} cfg={cfg} session={session} onChanged={() => toast('Pro is active. Thank you!', '👑')} />

      {!pro && <p className="note center">Monthly or yearly: no ads and unlimited entries. Pro for life is only given by Money Note — if you have it, it stays forever.</p>}

      <div className="section-title sm">More</div>
      <div className="list">
        <Row icon="file" color="#8E8E93" title="Terms of Use" chevron onClick={() => push('legal', { doc: 'terms' })} />
        <Row icon="message" color="#30D158" title="Help with a payment" sub="Support & feedback" chevron onClick={() => push('support')} />
      </div>
    </Screen>
  )
}

function Meter({ label, text, used }: { label: string; text: string; used: number }) {
  return (
    <div style={{ marginTop: 10 }}>
      <div className="hstack" style={{ justifyContent: 'space-between', fontSize: 14 }}>
        <span>{label}</span>
        <span className="muted num">{text}</span>
      </div>
      <div className="pro-meter">
        <motion.i initial={{ width: 0 }} animate={{ width: `${used * 100}%` }} transition={{ duration: 0.7 }} style={{ background: used > 0.85 ? 'var(--red)' : used > 0.6 ? 'var(--orange)' : 'var(--green)' }} />
      </div>
    </div>
  )
}

/** The free entries are used up: say so and open Money Note Pro */
export function limitReached(ui: { toast: (m: string, e?: string) => void; push: (n: 'pro') => void }) {
  ui.toast(`You've used your ${planConfig().limitEntries} free entries. Get Pro to add more`, '👑')
  ui.push('pro')
}

/** Tiny notice for the small desktop windows (floating widget, quick-add bubble) once the free entries are used */
export function LockedMini() {
  return (
    <div className="locked-mini">
      <span style={{ fontSize: 26 }}>👑</span>
      <b>{planConfig().limitEntries} free entries used</b>
      <span className="muted">Open Money Note to get Pro and add more.</span>
    </div>
  )
}
