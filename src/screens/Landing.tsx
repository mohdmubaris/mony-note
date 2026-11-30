import { animate, motion, useInView, useScroll, useTransform } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { Logo } from '../components/Logo'
import { fetchRemoteConfig, type RemoteConfig } from '../lib/cloud'
import { safeUrl } from '../lib/donate'
import { currencyFromDevice } from '../lib/locale'

/**
 * Website home page (only on the web, for first-time visitors and at /home).
 * Short, simple, lots of motion — and points people to the App Store / Google Play.
 */

const ease = [0.22, 1, 0.36, 1] as const
const rise = { hidden: { opacity: 0, y: 28 }, show: { opacity: 1, y: 0, transition: { duration: 0.7, ease } } }
const stagger = { hidden: {}, show: { transition: { staggerChildren: 0.09 } } }

function Count({ to, prefix = '' }: { to: number; prefix?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const seen = useInView(ref, { once: true })
  const [v, setV] = useState(0)
  useEffect(() => {
    if (!seen) return
    const c = animate(0, to, { duration: 1.6, ease, onUpdate: (x) => setV(x) })
    return () => c.stop()
  }, [seen, to])
  return (
    <span ref={ref}>
      {prefix}
      {Math.round(v).toLocaleString()}
    </span>
  )
}

const FEATURES = [
  { e: '⚡', t: 'Add in one tap', d: 'Pick a category, type the amount, done. Faster than writing it down.' },
  { e: '📩', t: 'Reads bank messages', d: 'Bank SMS, e-mail and payment apps pop up: “What was it for?” Tap, and it is saved.' },
  { e: '💚', t: 'Safe to spend', d: 'See how much you can spend today without breaking the month.' },
  { e: '🧾', t: 'Bills & subscriptions', d: 'Netflix, rent, credit card due dates — reminded before each one, so you never pay a late fee.' },
  { e: '🎯', t: 'Budgets & goals', d: 'Monthly, trips, weddings, Ramadan… and savings goals that keep you going.' },
  { e: '🤝', t: 'Friends ledger', d: 'Who owes whom, in any currency. Remind on WhatsApp with one tap.' },
  { e: '🔄', t: 'Every device', d: 'Phone, computer and browser stay in sync, encrypted.' },
]

const CATS = ['🛒 Groceries', '🍟 Eating Out', '⛽ Fuel', '🏠 Rent', '📱 Mobile', '✈️ Travel', '🎁 Gifts', '💊 Health', '🎬 Fun', '🚌 Transport', '☕ Coffee', '🧾 Bills']

export function Landing({ onStart }: { onStart: () => void }) {
  const [stores, setStores] = useState<RemoteConfig['stores']>()
  useEffect(() => {
    fetchRemoteConfig().then((r) => setStores(r?.stores))
    document.title = 'Mony Note — track every coin'
  }, [])
  const cur = currencyFromDevice()
  const ios = safeUrl(stores?.ios)
  const android = safeUrl(stores?.android)
  const hero = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const { scrollYProgress } = useScroll({ container: scroller })
  const phoneY = useTransform(scrollYProgress, [0, 0.4], [0, -60])
  const phoneR = useTransform(scrollYProgress, [0, 0.4], [-4, 4])

  const Stores = ({ center }: { center?: boolean }) => (
    <div className={`lp-stores${center ? ' center' : ''}`}>
      <StoreButton href={ios} os="ios" />
      <StoreButton href={android} os="android" />
      <motion.button whileHover={{ y: -2 }} whileTap={{ scale: 0.96 }} className="lp-web" onClick={onStart}>
        Use it in your browser →
      </motion.button>
    </div>
  )

  return (
    <div className="lp" ref={scroller}>
      <div className="lp-glow" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>

      <header className="lp-nav">
        <div className="lp-brand">
          <Logo size={32} /> Mony Note
        </div>
        <button className="lp-nav-btn" onClick={onStart}>
          Open app
        </button>
      </header>

      {/* ── hero ── */}
      <section className="lp-hero" ref={hero}>
        <motion.div className="lp-hero-text" variants={stagger} initial="hidden" animate="show">
          <motion.span variants={rise} className="lp-pill">
            Private · No ads · Try it free
          </motion.span>
          <motion.h1 variants={rise}>
            Know where every <span className="lp-grad">coin</span> goes.
          </motion.h1>
          <motion.p variants={rise}>Track spending in one tap, see what is safe to spend today, and stay on budget — on your phone, computer and browser.</motion.p>
          <motion.div variants={rise}>
            <Stores />
          </motion.div>
        </motion.div>

        <motion.div className="lp-phone" style={{ y: phoneY, rotate: phoneR }} initial={{ opacity: 0, y: 60, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.9, ease, delay: 0.2 }}>
          <div className="lp-screen">
            <div className="lp-s-label">Safe to spend today</div>
            <div className="lp-s-big">
              {cur} <Count to={148} />
            </div>
            <div className="lp-s-bar">
              <motion.i initial={{ width: 0 }} animate={{ width: '72%' }} transition={{ duration: 1.4, delay: 0.8, ease }} />
            </div>
            <div className="lp-s-cards">
              {[
                ['💸', 'Spent', 1240, '#FF453A'],
                ['👛', 'Balance', 8350, '#0A84FF'],
                ['💰', 'Income', 9600, '#30D158'],
              ].map(([e, l, v, c], i) => (
                <motion.div key={l as string} className="lp-s-card" style={{ '--c': c } as React.CSSProperties} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9 + i * 0.12 }}>
                  <span>{e}</span>
                  <small>{l}</small>
                  <b>
                    <Count to={v as number} />
                  </b>
                </motion.div>
              ))}
            </div>
            {[
              ['🛒', 'Groceries', '−86'],
              ['☕', 'Coffee', '−14'],
              ['💵', 'Salary', '+9,600'],
            ].map(([e, n, a], i) => (
              <motion.div key={n} className="lp-s-row" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 1.3 + i * 0.15, ease }}>
                <span className="lp-s-ico">{e}</span>
                <span className="grow">{n}</span>
                <b style={{ color: a.startsWith('+') ? '#30D158' : 'inherit' }}>{a}</b>
              </motion.div>
            ))}
          </div>
          {/* the "what was it for?" pop-up sliding in */}
          <motion.div className="lp-pop" initial={{ opacity: 0, y: -30, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: 2.1, type: 'spring', stiffness: 260, damping: 20 }}>
            <small>🪙 Mony Note · now</small>
            <b>
              {cur} 45.50 at Carrefour
            </b>
            <span>What was it for?</span>
            <div>
              <i>🛒 Groceries</i>
              <i>🍟 Eating Out</i>
            </div>
          </motion.div>
          {['🪙', '💵', '🪙', '💶'].map((c, i) => (
            <motion.span
              key={i}
              className="lp-coin"
              style={{ left: `${[-9, 93, 90, -8][i]}%`, top: `${[8, 30, 84, 58][i]}%` }}
              animate={{ y: [0, -14, 0], rotate: [0, 12, 0] }}
              transition={{ duration: 3 + i * 0.6, repeat: Infinity, ease: 'easeInOut', delay: i * 0.4 }}
            >
              {c}
            </motion.span>
          ))}
        </motion.div>
      </section>

      {/* ── moving categories ── */}
      <div className="lp-marquee" aria-hidden="true">
        <div>
          {[...CATS, ...CATS].map((c, i) => (
            <span key={i}>{c}</span>
          ))}
        </div>
      </div>

      {/* ── features ── */}
      <section className="lp-section">
        <motion.h2 initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.6, ease }}>
          Everything you need. <span className="lp-dim">Nothing you don't.</span>
        </motion.h2>
        <motion.div className="lp-grid" variants={stagger} initial="hidden" whileInView="show" viewport={{ once: true, margin: '-60px' }}>
          {FEATURES.map((f) => (
            <motion.div key={f.t} className="lp-card" variants={rise} whileHover={{ y: -6, rotate: -0.5 }}>
              <motion.span className="lp-card-e" whileHover={{ scale: 1.2, rotate: -8 }}>
                {f.e}
              </motion.span>
              <b>{f.t}</b>
              <p>{f.d}</p>
            </motion.div>
          ))}
        </motion.div>
      </section>

      {/* ── 3 steps ── */}
      <section className="lp-section">
        <motion.h2 initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.6, ease }}>
          Start in 30 seconds
        </motion.h2>
        <div className="lp-steps">
          {[
            ['1', 'Get the app', 'Try it free on iPhone, Android, Windows and the web.'],
            ['2', 'Add or let it capture', 'One tap per payment, or let bank messages fill it in.'],
            ['3', 'Spend with confidence', 'Safe-to-spend, budgets and charts keep you on track.'],
          ].map(([n, t, d], i) => (
            <motion.div key={n} className="lp-step" initial={{ opacity: 0, x: -30 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.15, duration: 0.6, ease }}>
              <motion.span className="lp-step-n" initial={{ scale: 0 }} whileInView={{ scale: 1 }} viewport={{ once: true }} transition={{ delay: 0.2 + i * 0.15, type: 'spring', stiffness: 300 }}>
                {n}
              </motion.span>
              <div>
                <b>{t}</b>
                <p>{d}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ── privacy ── */}
      <section className="lp-section">
        <motion.div className="lp-privacy" initial={{ opacity: 0, scale: 0.96 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true }} transition={{ duration: 0.7, ease }}>
          <motion.span className="lp-lock" animate={{ rotate: [0, -8, 8, 0] }} transition={{ duration: 2.4, repeat: Infinity, repeatDelay: 2 }}>
            🔒
          </motion.span>
          <div>
            <b>Your money stays yours</b>
            <p>No ads, no selling data. Bank messages are read on your phone only. Sync is encrypted, and you can delete everything any time.</p>
          </div>
        </motion.div>
      </section>

      {/* ── download ── */}
      <section className="lp-section lp-final">
        <motion.div className="lp-final-card" initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.7, ease }}>
          <motion.div animate={{ y: [0, -8, 0] }} transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}>
            <Logo size={72} animated />
          </motion.div>
          <h2>Get Mony Note — try it free</h2>
          <p>Best on your phone: one-tap adding, bank-message capture and home-screen widgets.</p>
          <Stores center />
        </motion.div>
      </section>

      <footer className="lp-foot">
        <span>© {new Date().getFullYear()} Mony Note</span>
        <a href="/privacy.html">Privacy</a>
        <a href="/terms.html">Terms</a>
        <button onClick={onStart}>Open web app</button>
      </footer>
    </div>
  )
}

function StoreButton({ href, os }: { href: string | null; os: 'ios' | 'android' }) {
  const label = os === 'ios' ? ['Download on the', 'App Store'] : ['Get it on', 'Google Play']
  const icon =
    os === 'ios' ? (
      <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true">
        <path d="M16.4 12.6c0-2.4 2-3.6 2.1-3.7-1.1-1.7-2.9-1.9-3.5-1.9-1.5-.2-2.9.9-3.7.9-.8 0-1.9-.9-3.2-.8-1.6 0-3.1 1-4 2.4-1.7 3-.4 7.3 1.2 9.7.8 1.2 1.8 2.5 3 2.4 1.2 0 1.7-.8 3.1-.8 1.5 0 1.9.8 3.2.8 1.3 0 2.2-1.2 3-2.4.9-1.4 1.3-2.7 1.3-2.8-.1 0-2.5-1-2.5-3.8zM14 5.4c.7-.8 1.1-1.9 1-3-1 0-2.1.7-2.8 1.5-.6.7-1.2 1.8-1 2.9 1.1.1 2.1-.6 2.8-1.4z" />
      </svg>
    ) : (
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path fill="#34A853" d="M3.6 1.8 13.5 12 3.6 22.2c-.4-.2-.6-.7-.6-1.2V3c0-.5.2-1 .6-1.2z" />
        <path fill="#FBBC04" d="m17 8.5-3.5 3.5L17 15.5l3.9-2.2c.7-.4.7-1.4 0-1.8L17 8.5z" />
        <path fill="#4285F4" d="M3.6 1.8c.3-.2.7-.2 1.1 0L17 8.5 13.5 12 3.6 1.8z" />
        <path fill="#EA4335" d="M13.5 12 17 15.5 4.7 22.2c-.4.2-.8.2-1.1 0L13.5 12z" />
      </svg>
    )
  const body = (
    <>
      {icon}
      <span>
        <small>{href ? label[0] : 'Coming soon to'}</small>
        <b>{label[1]}</b>
      </span>
    </>
  )
  return href ? (
    <motion.a className="lp-store" href={href} target="_blank" rel="noopener noreferrer" whileHover={{ y: -3, scale: 1.02 }} whileTap={{ scale: 0.96 }}>
      {body}
    </motion.a>
  ) : (
    <span className="lp-store soon" aria-disabled="true">
      {body}
    </span>
  )
}
