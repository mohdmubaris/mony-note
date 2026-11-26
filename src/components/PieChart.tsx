import { motion } from 'framer-motion'
import { useState, type ReactNode } from 'react'
import { num } from '../lib/format'

export interface Slice {
  key: string | number
  label: string
  value: number
  color: string
  emoji?: string
  onClick?: () => void
}

/**
 * Animated donut chart + legend. Tap a slice (or a legend row) to highlight it;
 * the centre then shows that slice's share.
 */
export function PieChart({ slices, total, center, size = 190, max = 6, money }: { slices: Slice[]; total?: number; center?: ReactNode; size?: number; max?: number; money: (v: number) => ReactNode }) {
  const [sel, setSel] = useState<string | number | null>(null)
  const sorted = [...slices].filter((s) => s.value > 0).sort((a, b) => b.value - a.value)
  // small slices go into "Other" so the chart stays readable
  const shown = sorted.slice(0, max)
  const rest = sorted.slice(max).reduce((s, x) => s + x.value, 0)
  if (rest > 0) shown.push({ key: '__other', label: 'Other', value: rest, color: '#8E8E93', emoji: '•••' })
  const sum = total ?? shown.reduce((s, x) => s + x.value, 0)
  if (!sum) return null

  const R = 42
  const C = 2 * Math.PI * R
  const gap = shown.length > 1 ? 1.2 : 0 // a hairline between slices
  let acc = 0
  const picked = shown.find((s) => s.key === sel)

  return (
    <div className="pie">
      <div className="pie-chart" style={{ width: size, height: size }}>
        <svg viewBox="0 0 100 100" role="img" aria-label="Pie chart">
          <circle cx="50" cy="50" r={R} className="pie-track" />
          {shown.map((s, i) => {
            const frac = s.value / sum
            const len = Math.max(0, frac * C - gap)
            const offset = -acc * C
            acc += frac
            const on = sel == null || sel === s.key
            return (
              <motion.circle
                key={s.key}
                cx="50"
                cy="50"
                r={R}
                fill="none"
                stroke={s.color}
                strokeLinecap="butt"
                initial={{ strokeDasharray: `0 ${C}`, opacity: 0 }}
                animate={{ strokeDasharray: `${len} ${C - len}`, opacity: on ? 1 : 0.28, strokeWidth: sel === s.key ? 15 : 12 }}
                transition={{ duration: 0.9, delay: i * 0.06, ease: [0.22, 1, 0.36, 1] }}
                style={{ strokeDashoffset: offset, transform: 'rotate(-90deg)', transformOrigin: '50% 50%', cursor: 'pointer' }}
                onClick={() => setSel(sel === s.key ? null : s.key)}
              />
            )
          })}
        </svg>
        <div className="pie-center">
          {picked ? (
            <>
              <span className="pie-emoji">{picked.emoji}</span>
              <b>{num((picked.value / sum) * 100, 0)}%</b>
              <span className="pie-sub">{picked.label}</span>
            </>
          ) : (
            center
          )}
        </div>
      </div>
      <div className="pie-legend">
        {shown.map((s) => (
          <button
            key={s.key}
            type="button"
            className={`pie-row${sel === s.key ? ' on' : ''}`}
            onClick={() => (sel === s.key && s.onClick ? s.onClick() : setSel(sel === s.key ? null : s.key))}
          >
            <i style={{ background: s.color }} />
            <span className="pie-name">
              {s.emoji && s.emoji !== '•••' ? `${s.emoji} ` : ''}
              {s.label}
            </span>
            <span className="pie-pct">{num((s.value / sum) * 100, 0)}%</span>
            <span className="pie-val">{money(s.value)}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
