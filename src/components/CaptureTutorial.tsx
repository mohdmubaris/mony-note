import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { setSetting } from '../db'
import { getCurrency } from '../lib/format'
import { canNativeCapture, captureStatus, DEFAULT_SOURCES, openAppInfo, openNotificationAccess, sendTestPopup, type CaptureSources } from '../lib/nativeCapture'
import { askNotifications } from '../lib/permissions'
import { useUI, type AppData } from '../store'
import { Icon } from './Icon'
import { Sheet, Toggle } from './ui'

/** What the pop-up looks like (shown in the tutorial) */
export function PopupPreview({ d }: { d: AppData }) {
  const cats = d.categories.filter((c) => c.kind === 'expense' && !c.archived).slice(0, 2)
  const top = [d.categories.find((c) => c.name === 'Groceries'), d.categories.find((c) => c.name === 'Eating Out')].filter(Boolean)
  const show = (top.length === 2 ? top : cats) as typeof cats
  return (
    <motion.div className="np" initial={{ y: -18, opacity: 0, scale: 0.97 }} animate={{ y: 0, opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 320, damping: 24, delay: 0.15 }}>
      <div className="np-head">
        <span className="np-app">🪙</span> Money Note · now
      </div>
      <div className="np-title">{getCurrency()} 45.50 at Carrefour</div>
      <div className="np-text">What was it for? Tap a category to add it</div>
      <div className="np-actions">
        {show.map((c) => (
          <span key={c.id}>
            {c.emoji} {c.name}
          </span>
        ))}
        <span>More…</span>
      </div>
    </motion.div>
  )
}

const Check = ({ on }: { on: boolean }) => (
  <motion.span className={`ct-check${on ? ' on' : ''}`} animate={{ scale: on ? [1, 1.25, 1] : 1 }}>
    {on ? <Icon name="check" size={15} stroke={3} /> : null}
  </motion.span>
)

/** The Android set-up, step by step (used in the tutorial sheet and on the Automatic capture screen) */
export function AndroidCaptureSteps({ d, onDone }: { d: AppData; onDone?: () => void }) {
  const { toast } = useUI()
  const [st, setSt] = useState({ listener: false, notifications: false })
  const sources = { ...DEFAULT_SOURCES, ...((d.settings.captureSources as Partial<CaptureSources>) ?? {}) }
  const refresh = () => void captureStatus().then(setSt)
  useEffect(() => {
    refresh()
    // coming back from Android settings
    const v = () => document.visibilityState === 'visible' && setTimeout(refresh, 300)
    document.addEventListener('visibilitychange', v)
    return () => document.removeEventListener('visibilitychange', v)
  }, [])
  const ready = st.listener && st.notifications
  const setSrc = (k: keyof CaptureSources, on: boolean) => setSetting('captureSources', { ...sources, [k]: on })
  return (
    <div className="ct-steps">
      <div className="ct-step">
        <Check on={st.notifications} />
        <div className="grow">
          <div className="ct-t">1 · Allow notifications</div>
          <div className="ct-s">So Money Note can show the pop-up.</div>
        </div>
        {!st.notifications && (
          <button className="btn sm primary" onClick={async () => (await askNotifications(), refresh())}>
            Allow
          </button>
        )}
      </div>
      <div className="ct-step">
        <Check on={st.listener} />
        <div className="grow">
          <div className="ct-t">2 · Allow notification access</div>
          <div className="ct-s">
            In the next screen, switch on <b>Money Note</b>. It reads only money messages, on your phone; nothing is uploaded.
          </div>
        </div>
        {!st.listener && (
          <button className="btn sm primary" onClick={() => openNotificationAccess()}>
            Open
          </button>
        )}
      </div>
      {!st.listener && (
        <div className="ct-help">
          <b>Switch greyed out or “Restricted setting”?</b> Android blocks this for apps installed from a file. Tap <b>App info</b> → <b>⋮</b> (top right) → <b>Allow restricted settings</b>, then come back and tap <b>Open</b> again.
          <button className="btn sm" onClick={() => openAppInfo()}>
            App info
          </button>
        </div>
      )}
      <div className="ct-step col">
        <div className="hstack" style={{ gap: 12 }}>
          <Check on={sources.sms || sources.email || sources.apps} />
          <div className="ct-t">3 · What should it watch?</div>
        </div>
        <div className="ct-src">
          {(
            [
              ['sms', '💬', 'Bank SMS', 'Messages from your bank'],
              ['email', '✉️', 'Email alerts', 'Gmail, Outlook and other mail apps'],
              ['apps', '🏦', 'Bank & payment apps', 'Bank apps, Google Pay, PhonePe, Apple Pay alerts…'],
            ] as const
          ).map(([k, e, t, s]) => (
            <div key={k} className="row">
              <span className="ico">{e}</span>
              <div className="main">
                <div className="title">{t}</div>
                <div className="sub">{s}</div>
              </div>
              <Toggle on={sources[k]} onChange={(v) => setSrc(k, v)} />
            </div>
          ))}
        </div>
      </div>
      <div className="ct-step">
        <Check on={false} />
        <div className="grow">
          <div className="ct-t">4 · Try it</div>
          <div className="ct-s">Sends a sample pop-up. Tap a category on it, just like a real payment.</div>
        </div>
        <button
          className="btn sm"
          disabled={!st.notifications}
          onClick={async () => {
            await sendTestPopup(getCurrency()).catch(() => {})
            toast('Check your notifications ↑', '🔔')
          }}
        >
          Test
        </button>
      </div>
      {onDone && (
        <button className="btn primary block mt" onClick={onDone}>
          {ready ? 'All set 🎉' : 'Later'}
        </button>
      )}
    </div>
  )
}

/** Quick tutorial, shown once in the Android app (and from Capture Inbox → ⚙︎) */
export function CaptureTutorial({ d, open, onClose }: { d: AppData; open: boolean; onClose: () => void }) {
  const [step, setStep] = useState(0)
  const close = () => {
    setSetting('captureIntro', true)
    setStep(0)
    onClose()
  }
  return (
    <Sheet open={open} onClose={close} title="Add payments from messages">
      <AnimatePresence mode="wait" initial={false}>
        {step === 0 || !canNativeCapture() ? (
          <motion.div key="intro" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.2 }}>
            <PopupPreview d={d} />
            <p className="ct-lead">
              When your bank sends an SMS, email or app alert, Money Note asks <b>what it was for</b>. Tap a category and the payment is added, even when the app is closed.
            </p>
            <ul className="ct-points">
              <li>⚡ One tap, no typing</li>
              <li>🧠 Learns your shops: next time the right category is first</li>
              <li>🔒 Read on your phone only, OTP codes are ignored</li>
            </ul>
            {canNativeCapture() ? (
              <button className="btn primary block" onClick={() => setStep(1)}>
                Set it up · 30 seconds
              </button>
            ) : (
              <button className="btn primary block" onClick={close}>
                Got it
              </button>
            )}
          </motion.div>
        ) : (
          <motion.div key="steps" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.2 }}>
            <AndroidCaptureSteps d={d} onDone={close} />
          </motion.div>
        )}
      </AnimatePresence>
    </Sheet>
  )
}
