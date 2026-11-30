import { motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { Logo } from '../components/Logo'
import { Row, Screen } from '../components/ui'
import { setSetting } from '../db'
import { signOutUser } from '../lib/auth'
import { removeAllData } from '../lib/data'
import { confirmDialog, ConfirmHost } from '../components/ui'
import { checkoutLink, openExternal, planConfig, refreshEntitlement, trialText, type PlanConfig, type PlanState } from '../lib/plan'
import { useUI, type AppData } from '../store'
import { Spinner } from './Auth'
import type { Session } from './Profile'

const INCLUDED: { e: string; t: string; s: string }[] = [
  { e: '♾️', t: 'Unlimited entries', s: 'Record as much as you like' },
  { e: '📱', t: 'All your devices', s: 'iPhone, Android, Windows and the web, in sync' },
  { e: '⚡', t: 'Every feature', s: 'Smart Capture, budgets, friends, bills, widgets' },
  { e: '🔐', t: 'Private, no ads', s: 'Your data is never sold' },
]

const dateText = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })

/** What the plan is right now, in one line */
export function planLine(p: PlanState, cfg: PlanConfig) {
  if (p.status === 'pro') return p.lifetime ? 'Pro for life. Thank you!' : `Pro · paid until ${dateText(p.proUntil ?? Date.now())}`
  if (p.status === 'locked') return p.reason === 'entries' ? `Free trial used up (${cfg.freeEntries} entries)` : 'Free trial ended'
  return `Free trial · ${trialText(p)}`
}

/** Subscribe button + "check again": shared by the Pro screen and the lock screen */
function Subscribe({ plan, cfg, session, onChanged }: { plan: PlanState; cfg: PlanConfig; session: Session | null | undefined; onChanged?: () => void }) {
  const [busy, setBusy] = useState<'pay' | 'check' | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const waiting = useRef(false)
  const isAccount = session?.mode === 'account'
  const ready = cfg.enabled && !!cfg.checkoutUrl

  const check = async (quiet = false) => {
    setBusy('check')
    const e = await refreshEntitlement()
    setBusy(null)
    const on = !!e && (e.lifetime || (e.proUntil ?? 0) > Date.now())
    if (on) onChanged?.()
    else if (!quiet) setMsg(e ? 'No active subscription found for this account yet. A payment can take a minute to arrive.' : 'Could not check. Make sure you are online and signed in.')
    return on
  }
  // coming back from the payment page: look a few times, the payment can take a moment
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

  const pay = async () => {
    setMsg(null)
    if (!isAccount) {
      // Pro belongs to an account, so it works on every device: sign in first
      await setSetting('session', null)
      return
    }
    setBusy('pay')
    const url = await checkoutLink().catch(() => null)
    setBusy(null)
    if (!url) return setMsg('The payment page is not available right now. Please try again later.')
    waiting.current = true
    openExternal(url)
  }

  if (plan.status === 'pro')
    return (
      <>
        {!plan.lifetime && cfg.manageUrl && (
          <button className="btn block mt" onClick={() => openExternal(cfg.manageUrl)}>
            Manage or cancel subscription
          </button>
        )}
      </>
    )
  return (
    <>
      <motion.button whileTap={{ scale: 0.97 }} className="btn block mt pro-buy" disabled={!ready || !!busy} onClick={pay}>
        {busy === 'pay' ? <Spinner /> : !ready ? 'Pro is coming soon' : isAccount ? `👑 Get Pro · ${cfg.price} / month` : 'Sign in to get Pro'}
      </motion.button>
      <p className="note center">
        {!ready
          ? 'You can keep using everything for now.'
          : isAccount
            ? `${cfg.price} every month. Opens our secure payment page in your browser. Cancel any time.`
            : 'Pro is linked to your account, so it works on all your devices.'}
      </p>
      {isAccount && ready && (
        <button className="btn block" disabled={!!busy} onClick={() => check()}>
          {busy === 'check' ? <Spinner /> : 'I already paid · check again'}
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

// ───────────────────────── More → Mony Note Pro ─────────────────────────
export function ProScreen({ d, plan }: { d: AppData; plan: PlanState }) {
  const { push, toast } = useUI()
  const cfg = planConfig()
  const session = d.settings.session as Session | null | undefined
  const pro = plan.status === 'pro'
  const usedDays = Math.min(1, Math.max(0, 1 - plan.daysLeft / cfg.trialDays))
  const usedEntries = Math.min(1, plan.entries / cfg.freeEntries)
  return (
    <Screen title="Mony Note Pro" back pushed>
      <motion.div className={`card pro-card${pro ? ' on' : ''}`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <div className="hstack" style={{ gap: 12, marginBottom: 12 }}>
          <motion.span className="pro-crown" animate={{ rotate: [0, -8, 8, 0] }} transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}>
            👑
          </motion.span>
          <div className="grow">
            <div style={{ fontSize: 19, fontWeight: 800 }}>{pro ? 'You are Pro' : `Mony Note Pro · ${cfg.price} / month`}</div>
            <div className="muted" style={{ fontSize: 14 }}>{planLine(plan, cfg)}</div>
          </div>
        </div>
        <Included />
      </motion.div>

      {!pro && (
        <div className="card mt">
          <b>Your free trial</b>
          <p className="muted" style={{ margin: '4px 0 12px', fontSize: 14, lineHeight: 1.5 }}>
            Everything is free for {cfg.trialDays} days or {cfg.freeEntries} entries, whichever comes first. After that, Pro is needed to keep using Mony Note.
          </p>
          <Meter label="Days" text={`${plan.daysLeft} of ${cfg.trialDays} left`} used={usedDays} />
          <Meter label="Entries" text={`${plan.entriesLeft} of ${cfg.freeEntries} left`} used={usedEntries} />
        </div>
      )}

      <Subscribe plan={plan} cfg={cfg} session={session} onChanged={() => toast('Pro is active. Thank you!', '👑')} />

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

// ───────────────────────── The trial is over: the app is locked until Pro ─────────────────────────
export function Paywall({ plan, session }: { plan: PlanState; session: Session | null | undefined }) {
  const cfg = planConfig()
  const isAccount = session?.mode === 'account'
  return (
    <motion.div className="paywall" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <ConfirmHost />
      <div className="paywall-in">
        <div className="center">
          <Logo size={64} />
          <h2 style={{ margin: '14px 0 6px', fontSize: 26 }}>Your free trial has ended</h2>
          <p className="muted" style={{ margin: '0 auto', maxWidth: 420, lineHeight: 1.55 }}>
            {plan.reason === 'entries' ? `You have recorded ${cfg.freeEntries} entries, the limit of the free trial.` : `Your ${cfg.trialDays} free days are over.`} Get Pro to open Mony Note again. Your data is safe on this device and is waiting for you.
          </p>
        </div>
        <div className="card pro-card mt">
          <div style={{ fontSize: 19, fontWeight: 800, marginBottom: 10 }}>
            👑 Mony Note Pro · {cfg.price} / month
          </div>
          <Included />
        </div>
        <Subscribe plan={plan} cfg={cfg} session={session} />
        <button
          className="muted paywall-alt"
          onClick={async () => {
            if (!(await confirmDialog({ title: 'Delete all my data?', text: 'Every transaction, budget and setting on this device is removed. This cannot be undone.', ok: 'Delete everything', danger: true }))) return
            await removeAllData()
            location.reload()
          }}
        >
          Delete all my data
        </button>
        {isAccount && (
          <button
            className="muted paywall-alt"
            onClick={async () => {
              await signOutUser().catch(() => {})
              await setSetting('session', null)
            }}
          >
            Sign in with a different account
          </button>
        )}
      </div>
    </motion.div>
  )
}

/** Tiny notice for the small desktop windows (floating widget, quick-add bubble) while the app is locked */
export function LockedMini() {
  return (
    <div className="locked-mini">
      <span style={{ fontSize: 26 }}>👑</span>
      <b>Free trial ended</b>
      <span className="muted">Open Mony Note to get Pro.</span>
    </div>
  )
}
