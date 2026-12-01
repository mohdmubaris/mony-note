import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { Icon } from '../components/Icon'
import { Logo } from '../components/Logo'
import { getCurrency, num } from '../lib/format'
import { COUNTRY_NAME, locateCurrency, sampleAmount } from '../lib/locale'
import { askNotifications, notificationState, type NotifState } from '../lib/permissions'
import { allCurrencies, currencyLabel } from '../lib/fx'
import { setSetting } from '../db'

// ───────────────────────── Splash ─────────────────────────
export function Splash() {
  return (
    <motion.div
      className="fullscreen center-col"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.04 }}
      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
      style={{ zIndex: 600 }}
    >
      <div style={{ position: 'relative', display: 'grid', placeItems: 'center' }}>
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            style={{ position: 'absolute', width: 140, height: 140, borderRadius: 40, border: '2px solid var(--brand-1)' }}
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 2.3, opacity: [0, 0.55, 0] }}
            transition={{ duration: 1.8, delay: 0.6 + i * 0.35, repeat: Infinity, ease: 'easeOut' }}
          />
        ))}
        <Logo size={124} animated />
      </div>
      <div style={{ marginTop: 34, display: 'flex', gap: 1, fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 36, letterSpacing: '-0.03em' }}>
        {'Money Note'.split('').map((ch, i) => (
          <motion.span key={i} initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.7 + i * 0.04, type: 'spring', stiffness: 300, damping: 20 }}>
            {ch === ' ' ? ' ' : ch}
          </motion.span>
        ))}
      </div>
      <motion.div className="muted" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.2 }} style={{ marginTop: 6, fontSize: 16 }}>
        Every coin, every moment.
      </motion.div>
    </motion.div>
  )
}

// ───────────────────────── Onboarding: 3 slides ─────────────────────────
const SLIDES = [
  {
    title: 'Every coin in one place',
    text: 'Cash, bank accounts, cards and savings. Track income, expenses, deposits and withdrawals in seconds.',
    art: <ArtWallets />,
    color: 'var(--brand-1)',
  },
  {
    title: 'Bank messages, recorded for you',
    text: 'When your bank sends an SMS or email, Money Note catches it. Just tap what it was for.',
    art: <ArtCapture />,
    color: '#0A84FF',
  },
  {
    title: 'Safe to spend, every day',
    text: 'Set your spending money once. Each day you see exactly how much you can spend after bills and savings. Spend less and tomorrow’s number grows.',
    art: <ArtInsights />,
    color: '#30D158',
  },
  {
    title: 'Friends, groups & privacy',
    text: 'Track money you lend and borrow, share budgets with your partner or roommates, and keep everything private and encrypted.',
    art: <ArtFriends />,
    color: '#BF5AF2',
  },
]

export function Onboarding({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0)
  const [dir, setDir] = useState(1)
  const go = (n: number) => {
    if (n < 0) return
    if (n >= SLIDES.length) return onDone()
    setDir(n > i ? 1 : -1)
    setI(n)
  }
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'Enter') go(i + 1)
      if (e.key === 'ArrowLeft') go(i - 1)
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  })
  const s = SLIDES[i]
  return (
    <motion.div className="fullscreen" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, x: -60 }} transition={{ duration: 0.4 }} style={{ zIndex: 550, display: 'flex', flexDirection: 'column' }}>
      <div className="hstack" style={{ justifyContent: 'space-between', padding: 'calc(var(--safe-t) + 16px) 20px 0' }}>
        <div className="hstack" style={{ gap: 10, fontWeight: 750, fontSize: 18 }}>
          <Logo size={32} /> Money Note
        </div>
        {i < SLIDES.length - 1 && (
          <button className="pill-btn" style={{ padding: '0 18px', height: 38 }} onClick={onDone}>
            Skip
          </button>
        )}
      </div>

      <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
        <AnimatePresence initial={false} custom={dir} mode="popLayout">
          <motion.div
            key={i}
            custom={dir}
            variants={{
              enter: (d: number) => ({ x: d * 120, opacity: 0 }),
              center: { x: 0, opacity: 1 },
              // leaves faster than the next one arrives, so quick taps never stack slides
              exit: (d: number) => ({ x: d * -80, opacity: 0, transition: { duration: 0.18, ease: 'easeIn' } }),
            }}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.5}
            onDragEnd={(_, info) => {
              if (info.offset.x < -60) go(i + 1)
              if (info.offset.x > 60) go(i - 1)
            }}
            style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '0 28px', textAlign: 'center', cursor: 'grab' }}
          >
            <div style={{ width: 'min(320px, 78vw, 40vh)', aspectRatio: '1', marginBottom: 'clamp(12px, 4vh, 44px)', position: 'relative', fontSize: 'min(16px, 2.2vh)' }}>{s.art}</div>
            <motion.h2 initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.12 }} style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(26px, 7vw, 34px)', letterSpacing: '-0.025em', margin: '0 0 12px', maxWidth: 480 }}>
              {s.title}
            </motion.h2>
            <motion.p className="muted" initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.2 }} style={{ fontSize: 17, lineHeight: 1.5, margin: 0, maxWidth: 420 }}>
              {s.text}
            </motion.p>
          </motion.div>
        </AnimatePresence>
      </div>

      <div style={{ padding: '0 24px calc(var(--safe-b) + 28px)', maxWidth: 520, width: '100%', margin: '0 auto' }}>
        <div className="hstack" style={{ justifyContent: 'center', gap: 8, marginBottom: 24 }}>
          {SLIDES.map((_, n) => (
            <motion.button
              key={n}
              onClick={() => go(n)}
              aria-label={`Slide ${n + 1}`}
              animate={{ width: n === i ? 28 : 8, background: n === i ? s.color : 'var(--text-3)' }}
              style={{ height: 8, borderRadius: 4 }}
            />
          ))}
        </div>
        <motion.button whileTap={{ scale: 0.97 }} className="btn primary block" style={{ height: 58, fontSize: 18, background: s.color, transition: 'background .4s' }} onClick={() => go(i + 1)}>
          {i === SLIDES.length - 1 ? 'Get started' : 'Next'} <Icon name="chev" size={20} stroke={2.6} />
        </motion.button>
      </div>
    </motion.div>
  )
}

// ───────── Slide illustrations (pure CSS/SVG + emoji, animated) ─────────
function Blob({ c, style }: { c: string; style?: React.CSSProperties }) {
  return <span style={{ position: 'absolute', borderRadius: '50%', background: c, filter: 'blur(40px)', opacity: 0.45, ...style }} />
}

function ArtWallets() {
  const items = [
    { e: '👛', l: 'Cash', a: 0 },
    { e: '🏦', l: 'Bank', a: 90 },
    { e: '💳', l: 'Card', a: 180 },
    { e: '🐷', l: 'Savings', a: 270 },
  ]
  return (
    <>
      <Blob c="var(--blob-2)" style={{ inset: '15%' }} />
      <Blob c="var(--blob-3)" style={{ left: '50%', top: '5%', width: '40%', height: '40%' }} />
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
        <motion.div initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 200, damping: 14 }}>
          <Logo size={110} />
        </motion.div>
      </div>
      <motion.div style={{ position: 'absolute', inset: 0 }} animate={{ rotate: 360 }} transition={{ duration: 40, repeat: Infinity, ease: 'linear' }}>
        {items.map((it, n) => {
          const rad = (it.a * Math.PI) / 180
          return (
            <motion.div
              key={it.l}
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: 0.25 + n * 0.12, type: 'spring', stiffness: 260, damping: 15 }}
              style={{ position: 'absolute', left: `${50 + Math.cos(rad) * 38}%`, top: `${50 + Math.sin(rad) * 38}%`, translate: '-50% -50%' }}
            >
              <motion.div animate={{ rotate: -360 }} transition={{ duration: 40, repeat: Infinity, ease: 'linear' }} className="onb-tile" style={{ width: 72, height: 72, borderRadius: 22, display: 'grid', placeItems: 'center', fontSize: 34 }}>
                {it.e}
              </motion.div>
            </motion.div>
          )
        })}
      </motion.div>
    </>
  )
}

function ArtCapture() {
  const cur = getCurrency()
  return (
    <>
      <Blob c="#0A84FF" style={{ inset: '10%' }} />
      <Blob c="var(--blob-2)" style={{ right: 0, bottom: 0, width: '45%', height: '45%' }} />
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 14, padding: '0 6%' }}>
        <motion.div
          className="glass"
          initial={{ x: -80, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          transition={{ delay: 0.15, type: 'spring', stiffness: 200, damping: 18 }}
          style={{ borderRadius: '20px 20px 20px 6px', padding: '12px 14px', textAlign: 'left', fontSize: 14, lineHeight: 1.4 }}
        >
          <div className="hstack" style={{ gap: 6, fontWeight: 700, fontSize: 12, color: 'var(--text-2)', marginBottom: 4 }}>
            <Icon name="message" size={14} /> BANK · now
          </div>
          Purchase of <b>{cur} {num(sampleAmount(45.5, cur))}</b> with card ••1234 at <b>CARREFOUR</b>
        </motion.div>
        <motion.div initial={{ scale: 0 }} animate={{ scale: 1, rotate: [0, 0, 360] }} transition={{ delay: 0.6, duration: 0.8 }} style={{ alignSelf: 'center', fontSize: 30 }}>
          ⚡
        </motion.div>
        <motion.div className="glass" initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.85, type: 'spring', stiffness: 200, damping: 18 }} style={{ borderRadius: 20, padding: 14, textAlign: 'left' }}>
          <div style={{ fontWeight: 800, fontSize: 22, color: 'var(--red)' }}>−{cur} {num(sampleAmount(45.5, cur))}</div>
          <div className="muted" style={{ fontSize: 12.5, margin: '2px 0 10px' }}>
            What was it for?
          </div>
          <div className="hstack" style={{ gap: 6, flexWrap: 'wrap' }}>
            {['🛒 Groceries', '🍟 Eating Out', '🛍️ Shopping'].map((c, n) => (
              <motion.span
                key={c}
                className="chip"
                initial={{ scale: 0 }}
                animate={n === 0 ? { scale: [0, 1, 1.12, 1] } : { scale: 1 }}
                transition={{ delay: 1.1 + n * 0.1, duration: n === 0 ? 0.9 : 0.3 }}
                style={{ height: 30, fontSize: 12.5, ...(n === 0 ? { background: 'color-mix(in srgb, var(--green) 20%, transparent)', borderColor: 'var(--green)', color: 'var(--green)' } : {}) }}
              >
                {c}
              </motion.span>
            ))}
          </div>
        </motion.div>
      </div>
    </>
  )
}

function ArtInsights() {
  const cur = getCurrency()
  const r = 70
  const c = 2 * Math.PI * r
  return (
    <>
      <Blob c="#30D158" style={{ inset: '12%' }} />
      <Blob c="var(--blob-5)" style={{ left: 0, top: 0, width: '45%', height: '45%' }} />
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
        <svg width="190" height="190" viewBox="0 0 180 180" style={{ transform: 'rotate(-90deg)' }}>
          <circle cx="90" cy="90" r={r} fill="none" stroke="var(--card-3)" strokeWidth="16" />
          <motion.circle cx="90" cy="90" r={r} fill="none" stroke="#30D158" strokeWidth="16" strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * 0.28 }} transition={{ delay: 0.3, duration: 1.4, ease: [0.22, 1, 0.36, 1] }} />
        </svg>
        <div style={{ position: 'absolute', textAlign: 'center' }}>
          <div className="muted" style={{ fontSize: 12, fontWeight: 700 }}>
            SAFE TODAY
          </div>
          <motion.div initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.9, type: 'spring' }} style={{ fontSize: 28, fontWeight: 800, color: '#30D158' }}>
            {cur} {num(sampleAmount(86, cur), 0)}
          </motion.div>
        </div>
      </div>
      {/* how the number is made, as three small steps */}
      {[
        { t: '💰 Your money', x: '0%', y: '6%', d: 0.45 },
        { t: '🧾 − bills', x: '62%', y: '4%', d: 0.6 },
        { t: '🎯 − goals', x: '0%', y: '82%', d: 0.75 },
        { t: '📅 ÷ days', x: '64%', y: '84%', d: 0.9 },
      ].map((b) => (
        <motion.div
          key={b.t}
          className="onb-tile"
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: b.d, type: 'spring', stiffness: 320, damping: 22 }}
          style={{ position: 'absolute', left: b.x, top: b.y, padding: '8px 12px', borderRadius: 14, fontSize: 13.5, fontWeight: 700, whiteSpace: 'nowrap' }}
        >
          {b.t}
        </motion.div>
      ))}
    </>
  )
}

function ArtFriends() {
  const cur = getCurrency()
  return (
    <>
      <Blob c="#BF5AF2" style={{ inset: '14%' }} />
      <Blob c="var(--blob-1)" style={{ right: 0, top: 0, width: '42%', height: '42%' }} />
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '14%' }}>
        {[
          { l: 'You', c: '#0A84FF', d: 0.1 },
          { l: 'S', c: '#FF9F0A', d: 0.25 },
        ].map((p) => (
          <motion.div
            key={p.l}
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: p.d, type: 'spring', stiffness: 300, damping: 18 }}
            style={{ width: 84, height: 84, borderRadius: '50%', background: p.c, color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: p.l.length > 1 ? 20 : 32, boxShadow: `0 10px 30px ${p.c}66` }}
          >
            {p.l}
          </motion.div>
        ))}
      </div>
      <motion.div
        className="onb-tile"
        initial={{ y: 16, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.55, type: 'spring', stiffness: 260, damping: 20 }}
        style={{ position: 'absolute', left: '50%', top: '18%', translate: '-50% 0', padding: '8px 14px', borderRadius: 14, fontWeight: 800, color: 'var(--green)', whiteSpace: 'nowrap' }}
      >
        You’ll get {cur} {num(sampleAmount(150, cur), 0)}
      </motion.div>
      <motion.div
        animate={{ x: [-10, 10, -10] }}
        transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
        style={{ position: 'absolute', left: '50%', top: '47%', translate: '-50% -50%', fontSize: 26 }}
      >
        ⇄
      </motion.div>
      {[
        { t: '🏠 Roommates', x: '2%', y: '78%', d: 0.8 },
        { t: '❤️ Couple', x: '66%', y: '80%', d: 0.95 },
        { t: '🔒 Encrypted', x: '30%', y: '92%', d: 1.1 },
      ].map((b) => (
        <motion.div
          key={b.t}
          className="onb-tile"
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: b.d, type: 'spring', stiffness: 320, damping: 22 }}
          style={{ position: 'absolute', left: b.x, top: b.y, padding: '7px 11px', borderRadius: 13, fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap' }}
        >
          {b.t}
        </motion.div>
      ))}
    </>
  )
}

// ───────────────────────── Permissions: location → currency, notifications ─────────────────────────
type LocState = { s: 'idle' | 'busy' } | { s: 'done'; country: string | null; currency: string; ok: boolean }

export function Permissions({ currency, hasData, onDone }: { currency: string; hasData: boolean; onDone: () => void }) {
  const [loc, setLoc] = useState<LocState>({ s: 'idle' })
  const [notif, setNotif] = useState<NotifState | 'busy'>('default')
  const [cur, setCur] = useState(currency)
  useEffect(() => {
    notificationState().then(setNotif)
  }, [])
  const pickCurrency = async (c: string) => {
    setCur(c)
    await setSetting('currency', c)
  }
  const askLocation = async () => {
    setLoc({ s: 'busy' })
    const r = await locateCurrency()
    setLoc({ s: 'done', country: r.country, currency: r.currency, ok: r.ok })
    if (r.country) await setSetting('country', r.country)
    // never silently change the currency of existing records
    if (!hasData) await pickCurrency(r.currency)
  }
  const askNotif = async () => {
    setNotif('busy')
    setNotif(await askNotifications())
  }
  const place = loc.s === 'done' && loc.country ? COUNTRY_NAME[loc.country] ?? loc.country : null
  return (
    <motion.div className="fullscreen perms" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }} style={{ zIndex: 550 }}>
      <div className="perms-inner">
        <Logo size={56} />
        <h1>Almost ready</h1>
        <p className="muted">Two quick permissions make Money Note fit you. You can change them anytime in Settings.</p>

        <motion.div className="perm-card" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}>
          <span className="perm-ic" style={{ background: 'var(--blue)' }}>📍</span>
          <div className="grow">
            <b>Location → your currency</b>
            <span>Used once to set your currency: ₹ INR in India, AED in the UAE, £ GBP in the UK, $ USD in the US… Your location stays on your phone.</span>
            {loc.s === 'done' && (
              <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="perm-result" style={{ color: loc.ok ? 'var(--green)' : 'var(--orange)' }}>
                {loc.ok ? `✓ ${place ?? 'Your location'} · ${loc.currency}` : `Location not allowed · using ${loc.currency}${place ? ` (${place})` : ''} from your phone settings`}
              </motion.span>
            )}
            {loc.s === 'done' && hasData && loc.currency !== cur && (
              <button className="btn sm primary mt" onClick={() => pickCurrency(loc.currency)}>
                Switch to {loc.currency}
              </button>
            )}
          </div>
          {loc.s !== 'done' && (
            <button className="btn sm primary" disabled={loc.s === 'busy'} onClick={askLocation}>
              {loc.s === 'busy' ? '…' : 'Allow'}
            </button>
          )}
        </motion.div>

        <motion.div className="perm-card" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.14 }}>
          <span className="perm-ic" style={{ background: 'var(--green)' }}>💱</span>
          <div className="grow">
            <b>Currency</b>
            <span>Every amount in the app uses it.</span>
          </div>
          <select className="input perm-select" value={cur} onChange={(e) => pickCurrency(e.target.value)} aria-label="Currency">
            {allCurrencies().map((c) => (
              <option key={c} value={c}>
                {currencyLabel(c)}
              </option>
            ))}
          </select>
        </motion.div>

        <motion.div className="perm-card" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>
          <span className="perm-ic" style={{ background: 'var(--orange)' }}>🔔</span>
          <div className="grow">
            <b>Notifications</b>
            <span>Bills due, budget alerts, friends who owe you and your weekly summary. No spam.</span>
            {notif === 'granted' && <span className="perm-result" style={{ color: 'var(--green)' }}>✓ Notifications on</span>}
            {notif === 'denied' && <span className="perm-result" style={{ color: 'var(--orange)' }}>Blocked. Turn them on in your phone's settings anytime.</span>}
            {notif === 'unsupported' && <span className="perm-result" style={{ color: 'var(--text-2)' }}>On iPhone: add Money Note to your Home Screen (Share → Add to Home Screen) or install the app to get notifications.</span>}
          </div>
          {(notif === 'default' || notif === 'busy') && (
            <button className="btn sm primary" disabled={notif === 'busy'} onClick={askNotif}>
              {notif === 'busy' ? '…' : 'Allow'}
            </button>
          )}
        </motion.div>

        <p className="perm-privacy">🔒 No tracking. Money Note never follows you across other apps or websites, never sells your data.</p>

        <motion.button whileTap={{ scale: 0.97 }} className="btn primary block" style={{ height: 56, fontSize: 18 }} onClick={onDone}>
          Continue <Icon name="chev" size={20} stroke={2.6} />
        </motion.button>
      </div>
    </motion.div>
  )
}