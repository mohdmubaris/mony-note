import { AnimatePresence, motion } from 'framer-motion'
import { useMemo } from 'react'
import { money, TYPE_META } from '../lib/format'
import { useUI, type Burst } from '../store'
import type { TxType } from '../types'
import { Icon, type IconName } from './Icon'
import { SyncBar } from './SyncBar'

const PARTICLE: Record<TxType, string> = {
  income: '🪙',
  deposit: '🪙',
  expense: '💸',
  withdrawal: '💵',
  saving: '🪙',
  transfer: '✨',
}
const ICON: Record<TxType, IconName> = {
  income: 'arrowDown',
  deposit: 'arrowDown',
  expense: 'arrowUp',
  withdrawal: 'arrowUp',
  saving: 'piggy',
  transfer: 'repeat',
}
const WORD: Record<TxType, string> = {
  income: 'Income added',
  deposit: 'Money in',
  expense: 'Expense saved',
  withdrawal: 'Money out',
  saving: 'Saved',
  transfer: 'Transferred',
}

const ease = [0.22, 1, 0.36, 1] as const

/**
 * Money feedback: one clear glass card in the middle (nothing overlaps the text),
 * a soft dim behind it and a few coins. ~1.1 s, transform/opacity only so it stays smooth.
 */
function BurstFx({ b }: { b: Burst }) {
  const meta = TYPE_META[b.type]
  const up = meta.sign >= 0
  const parts = useMemo(
    () =>
      Array.from({ length: 10 }, (_, i) => {
        const a = (Math.PI * 2 * i) / 10 + (Math.random() - 0.5) * 0.35
        const dist = 110 + Math.random() * 70
        return { x: Math.cos(a) * dist, y: Math.sin(a) * dist * 0.75 + (up ? -30 : 30), s: 0.7 + Math.random() * 0.45, d: 0.08 + Math.random() * 0.08 }
      }),
    [up],
  )
  return (
    <motion.div className="burst" style={{ '--c': meta.color } as React.CSSProperties} initial={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.22 } }}>
      <motion.div className="burst-dim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }} />
      {parts.map((p, i) => (
        <motion.span
          key={i}
          className="particle"
          initial={{ x: 0, y: 0, scale: 0, opacity: 0 }}
          animate={{ x: p.x, y: p.y, scale: p.s, opacity: [0, 1, 0] }}
          transition={{ duration: 0.85, delay: p.d, ease }}
        >
          {PARTICLE[b.type]}
        </motion.span>
      ))}
      <motion.div
        className="burst-card"
        initial={{ scale: 0.82, opacity: 0, y: up ? 14 : -14 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 520, damping: 30 }}
      >
        <motion.span className="burst-ic" initial={{ scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 500, damping: 18, delay: 0.06 }}>
          <Icon name={ICON[b.type]} size={22} stroke={2.6} />
        </motion.span>
        <span className="burst-txt">
          <span className="burst-amt num">
            {b.type === 'transfer' ? '' : meta.sign > 0 ? '+' : '−'}
            {money(b.amount)}
          </span>
          <span className="burst-word">{WORD[b.type]}</span>
        </span>
      </motion.div>
    </motion.div>
  )
}

export function Overlays() {
  const { burst, toasts, dismissToast } = useUI()
  return (
    <>
      <AnimatePresence>{burst && <BurstFx key={burst.id} b={burst} />}</AnimatePresence>
      <div className="toast-wrap" aria-live="polite">
        <SyncBar />
        <AnimatePresence initial={false}>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout="position"
              className="toast glass"
              initial={{ opacity: 0, y: -18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.97, transition: { duration: 0.18 } }}
              transition={{ type: 'spring', stiffness: 460, damping: 34 }}
            >
              {t.icon && <span style={{ fontSize: 18 }}>{t.icon}</span>}
              {t.text}
              {t.action && (
                <button
                  className="toast-action"
                  onClick={() => {
                    t.action!.run()
                    dismissToast(t.id)
                  }}
                >
                  {t.action.label}
                </button>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </>
  )
}
