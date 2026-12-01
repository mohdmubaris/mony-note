import { AnimatePresence, animate, motion, useDragControls } from 'framer-motion'
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { getCurrency, num } from '../lib/format'
import { useUI } from '../store'
import { Icon, type IconName } from './Icon'
import { IconLibrary } from './IconLibrary'

export const spring = { type: 'spring' as const, stiffness: 420, damping: 36 }
export const softSpring = { type: 'spring' as const, stiffness: 260, damping: 30 }

// ───────── media query hook ─────────
export function useMedia(q: string) {
  return useSyncExternalStore(
    (cb) => {
      const m = matchMedia(q)
      m.addEventListener('change', cb)
      return () => m.removeEventListener('change', cb)
    },
    () => matchMedia(q).matches,
  )
}
export const useIsDesktop = () => useMedia('(min-width: 1024px)')
export const useIsWide = () => useMedia('(min-width: 768px)')

// ───────── Screen with collapsing large title ─────────
const TAB_NAMES = new Set(['Tracking', 'Overview', 'Budgets', 'Friends', 'Shared', 'More'])

export function Screen({
  title,
  subtitle,
  back,
  left,
  right,
  children,
  wide,
  pushed,
}: {
  title: string
  subtitle?: ReactNode
  back?: boolean
  left?: ReactNode
  right?: ReactNode
  children: ReactNode
  wide?: boolean
  pushed?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [scrolled, setScrolled] = useState(false)
  const { pop } = useUI()
  // the main tabs don't repeat their name (the tab bar already shows where you are);
  // a tab that shows something else (e.g. a chosen month) still says so
  const quiet = !pushed && TAB_NAMES.has(title)
  return (
    <div className={`screen${pushed ? ' pushed' : ''}${quiet ? ' no-title' : ''}`} ref={ref} onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 36)}>
      <div className={`screen-inner${wide ? ' wide' : ''}`}>
        <div className={`hdr-bar${scrolled ? ' scrolled' : ''}`}>
          {back && (
            <motion.button whileTap={{ scale: 0.9 }} className="icon-btn" onClick={pop} aria-label="Back">
              <Icon name="back" />
            </motion.button>
          )}
          {left}
          {!quiet && <div className="small-title">{title}</div>}
          <div className="spacer" />
          {right}
        </div>
        {!quiet && (
          <motion.h1 className="big-title" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}>
            {title}
          </motion.h1>
        )}
        {subtitle && <div className="subtitle">{subtitle}</div>}
        {children}
      </div>
    </div>
  )
}

// ───────── Reveal on scroll ─────────
export function Reveal({ children, delay = 0, className, style }: { children: ReactNode; delay?: number; className?: string; style?: React.CSSProperties }) {
  return (
    <motion.div
      className={className}
      style={style}
      initial={{ opacity: 0, y: 22, scale: 0.98 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, margin: '-30px' }}
      transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  )
}

// ───────── Animated counter ─────────
export function AnimatedNumber({ value, decimals = 2, className }: { value: number; decimals?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const prev = useRef(0)
  useEffect(() => {
    const from = prev.current
    prev.current = value
    const ctrl = animate(from, value, {
      duration: Math.min(1.2, 0.5 + Math.log10(Math.abs(value - from) + 1) * 0.12),
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => {
        if (ref.current) ref.current.textContent = num(v, decimals)
      },
    })
    return () => ctrl.stop()
  }, [value, decimals])
  return (
    <span ref={ref} className={className}>
      {num(value, decimals)}
    </span>
  )
}

/** Money amount that respects Privacy Blur mode */
export function Amount({
  value,
  cur = true,
  sign,
  className = '',
  animated = true,
  currency,
}: {
  value: number
  cur?: boolean
  sign?: boolean
  className?: string
  animated?: boolean
  currency?: string
}) {
  const s = sign ? (value > 0 ? '+' : value < 0 ? '−' : '') : value < 0 ? '−' : ''
  return (
    <span className={`amt num ${className}`}>
      {s}
      {cur && <>{currency ?? getCurrency()} </>}
      {animated ? <AnimatedNumber value={Math.abs(value)} /> : num(Math.abs(value))}
    </span>
  )
}

// ───────── Progress ring ─────────
export function Ring({
  value,
  size = 120,
  stroke = 11,
  color = 'var(--green)',
  children,
  track = 'var(--card-3)',
}: {
  value: number
  size?: number
  stroke?: number
  color?: string
  children?: ReactNode
  track?: string
}) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0))
  // A CSS transition always ends at the right value. (A JS animation started while its tab was hidden —
  // the tabs stay alive in the background — could stop half-way and leave the ring empty.)
  // The ring grows in once the screen is really shown: effects only run then.
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(true))
    return () => cancelAnimationFrame(id)
  }, [])
  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          style={{ strokeDashoffset: shown ? c * (1 - v) : c, transition: 'stroke-dashoffset 1.1s cubic-bezier(0.22, 1, 0.36, 1), stroke 0.3s' }}
        />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center' }}>{children}</div>
    </div>
  )
}

// ───────── Skeleton ─────────
export function Skel({ h = 16, w = '100%', r = 12, style }: { h?: number; w?: number | string; r?: number; style?: React.CSSProperties }) {
  return <div className="skel" style={{ height: h, width: w, borderRadius: r, ...style }} />
}
export function SkeletonScreen() {
  return (
    <div className="screen">
      <div className="screen-inner">
        <Skel h={44} w={150} r={22} style={{ marginBottom: 24 }} />
        <Skel h={40} w={220} style={{ marginBottom: 20 }} />
        <Skel h={150} r={22} style={{ marginBottom: 22 }} />
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="hstack" style={{ marginBottom: 18 }}>
            <Skel h={40} w={40} r={20} />
            <div className="grow vstack" style={{ gap: 8 }}>
              <Skel h={14} w="55%" />
              <Skel h={12} w="30%" />
            </div>
            <Skel h={16} w={60} />
          </div>
        ))}
      </div>
    </div>
  )
}

// ───────── Rows ─────────
export function Row({
  icon,
  emoji,
  color,
  title,
  sub,
  end,
  onClick,
  chevron,
  danger,
}: {
  icon?: IconName
  emoji?: string
  color?: string
  title: ReactNode
  sub?: ReactNode
  end?: ReactNode
  onClick?: () => void
  chevron?: boolean
  danger?: boolean
}) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag className={`row${danger ? ' danger' : ''}`} onClick={onClick}>
      {icon && (
        <span className="ico-box" style={{ background: color ?? 'var(--card-3)' }}>
          <Icon name={icon} />
        </span>
      )}
      {emoji && <span className="ico">{emoji}</span>}
      <div className="main">
        <div className="title">{title}</div>
        {sub && <div className="sub">{sub}</div>}
      </div>
      {(end != null || chevron) && (
        <div className="end">
          {end}
          {chevron && <Icon name="chev" className="chev" />}
        </div>
      )}
    </Tag>
  )
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={`toggle${on ? ' on' : ''}`} onClick={(e) => (e.stopPropagation(), onChange(!on))}>
      <i />
    </button>
  )
}

let segId = 0
export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  const [id] = useState(() => `seg${segId++}`)
  return (
    <div className="seg" role="tablist">
      {options.map((o) => (
        <button type="button" key={o.value} role="tab" aria-selected={o.value === value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.value === value && <motion.span layoutId={id} className="seg-hl" transition={spring} />}
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Empty({ emoji, title, text, action }: { emoji: string; title: string; text?: string; action?: ReactNode }) {
  return (
    <motion.div className="empty" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={softSpring}>
      <motion.div className="em" animate={{ y: [0, -6, 0] }} transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}>
        {emoji}
      </motion.div>
      <h4>{title}</h4>
      {text && <p>{text}</p>}
      {action && <div className="mt">{action}</div>}
    </motion.div>
  )
}

// ───────── Sheet: bottom sheet on phones, centered glass modal on tablet/desktop ─────────
export function Sheet({
  open,
  onClose,
  title,
  children,
  full,
  left,
  right,
}: {
  open: boolean
  onClose: () => void
  title?: ReactNode
  children: ReactNode
  full?: boolean
  left?: ReactNode
  right?: ReactNode
}) {
  const wide = useIsWide()
  const drag = useDragControls()
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, onClose])
  // portal to <body> so sheets opened inside pushed screens sit above the tab bar
  return createPortal(
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            className={`sheet${full ? ' full' : ''}`}
            initial={wide ? { opacity: 0, scale: 0.94, y: 20 } : { y: '100%' }}
            animate={wide ? { opacity: 1, scale: 1, y: 0 } : { y: 0 }}
            exit={wide ? { opacity: 0, scale: 0.96, y: 10 } : { y: '100%' }}
            transition={wide ? { type: 'spring', stiffness: 380, damping: 32 } : { type: 'spring', stiffness: 380, damping: 40 }}
            drag={wide ? false : 'y'}
            dragControls={drag}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, i) => {
              if (i.offset.y > 110 || i.velocity.y > 600) onClose()
            }}
          >
            <div onPointerDown={(e) => drag.start(e)} style={{ touchAction: 'none' }}>
              <div className="grab" />
              {(title || left || right) && (
                <div className="sheet-head">
                  {left ?? (
                    <motion.button whileTap={{ scale: 0.9 }} className="icon-btn" onClick={onClose} aria-label="Close">
                      <Icon name="close" />
                    </motion.button>
                  )}
                  <h3>{title}</h3>
                  {right ?? <div style={{ width: 44 }} />}
                </div>
              )}
            </div>
            <div className="sheet-body">{children}</div>
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    document.body,
  )
}

// ───────── Global confirm dialog ─────────
type ConfirmReq = { title: string; text?: string; ok?: string; danger?: boolean; resolve: (v: boolean) => void }
let confirmListener: ((r: ConfirmReq | null) => void) | null = null
export function confirmDialog(opts: Omit<ConfirmReq, 'resolve'>) {
  return new Promise<boolean>((resolve) => confirmListener?.({ ...opts, resolve }))
}
export function ConfirmHost() {
  const [req, setReq] = useState<ConfirmReq | null>(null)
  useEffect(() => {
    confirmListener = setReq
    return () => {
      confirmListener = null
    }
  }, [])
  const done = (v: boolean) => {
    req?.resolve(v)
    setReq(null)
  }
  return (
    <Sheet open={!!req} onClose={() => done(false)} title={req?.title}>
      {req?.text && <p className="muted center" style={{ margin: '4px 6px 20px', lineHeight: 1.5 }}>{req.text}</p>}
      <div className="grid-2">
        <button className="btn" onClick={() => done(false)}>
          Cancel
        </button>
        <button className={`btn ${req?.danger ? 'danger' : 'primary'}`} onClick={() => done(true)}>
          {req?.ok ?? 'OK'}
        </button>
      </div>
    </Sheet>
  )
}

// ───────── Emoji picker ─────────
export const EMOJI_GROUPS: [string, string[]][] = [
  ['Food', '🍽️ 🍟 🍔 🍕 🌮 🍜 🍣 🥗 🍳 🥐 🍰 🍩 ☕ 🧃 🍺 🍷 🥤 🛒 🥦 🍎 🍉 🧀 🥩 🍗'.split(' ')],
  ['Transport', '🚌 🚕 🚗 ⛽ 🚇 ✈️ 🚲 🛵 🚆 🅿️ 🚢 🛞'.split(' ')],
  ['Home', '🏠 💡 💧 🔥 📶 🛋️ 🧹 🧺 🔧 🪴 🛏️ 🔑'.split(' ')],
  ['Shopping', '🛍️ 👕 👟 👗 💄 💈 ⌚ 💍 🎒 🕶️ 🧴 📦'.split(' ')],
  ['Health', '💊 🏥 🦷 🏋️ 🧘 🩺 👓 🧠'.split(' ')],
  ['Money', '💵 💰 💳 🏦 💸 🪙 📈 📉 🐷 🧾 💼 💻 🏧 🤝'.split(' ')],
  ['Fun', '🎬 🎮 🎵 🎉 🎁 📚 🎨 ⚽ 🏖️ 🎟️ 🎲 📱 📺 🎧'.split(' ')],
  ['People', '👨‍👩‍👧 👶 🧒 👵 🐶 🐱 ❤️ 🙏 🕌 🎓 👷 ✨'.split(' ')],
]

/** Icon picker: the searchable icon library */
export function EmojiGrid({ value, onPick }: { value?: string; onPick: (e: string) => void }) {
  return <IconLibrary value={value} onPick={onPick} />
}

export const COLORS = ['#0A84FF', '#30D158', '#FF453A', '#FF9F0A', '#FFD60A', '#BF5AF2', '#64D2FF', '#FF375F', '#5E5CE6', '#AC8E68', '#8E8E93', '#32D74B']
export function ColorPick({ value, onPick }: { value: string; onPick: (c: string) => void }) {
  return (
    <div className="hstack wrap" style={{ gap: 10 }}>
      {COLORS.map((c) => (
        <motion.button
          key={c}
          whileTap={{ scale: 0.85 }}
          onClick={() => onPick(c)}
          aria-label={c}
          style={{
            width: 34,
            height: 34,
            borderRadius: '50%',
            background: c,
            boxShadow: value === c ? `0 0 0 3px var(--bg), 0 0 0 5px ${c}` : 'none',
          }}
        />
      ))}
    </div>
  )
}
