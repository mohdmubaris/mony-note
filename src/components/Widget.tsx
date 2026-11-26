import { motion } from 'framer-motion'
import type { CSSProperties } from 'react'
import { fmt, type WidgetData } from '../lib/widgets'
import type { WidgetConfig, WidgetSize } from '../types'

/** Renders one widget at its real size. Same look as the phone/desktop home-screen widgets. */
export function WidgetView({
  data,
  size,
  config,
  onAction,
  editing,
}: {
  data: WidgetData
  size: WidgetSize
  config: WidgetConfig
  onAction?: (href: string) => void
  editing?: boolean
}) {
  const light = config.bg === 'solid' || config.bg === 'gradient'
  const tone = data.tone === 'bad' ? '#FF453A' : data.tone === 'warn' ? '#FF9F0A' : '#30D158'
  const style = {
    '--wc': config.color,
    '--wt': light ? '#fff' : 'var(--text)',
    '--ws': light ? 'rgba(255,255,255,.78)' : 'var(--text-2)',
    '--wa': light ? '#fff' : config.color,
    '--wtone': light ? '#fff' : tone,
  } as CSSProperties
  const money = (v: number, sign = false) => {
    if (config.hideAmounts) return '•••••'
    const s = sign ? (v > 0 ? '+' : v < 0 ? '−' : '') : v < 0 ? '−' : ''
    return s + fmt(Math.abs(v), config.compact || size === 'small')
  }
  const valueStr = data.valueText ?? (data.value != null ? money(data.value, data.sign) : '')

  const header = (
    <div className="w-head">
      <span className="w-ico">{data.icon}</span>
      <span className="w-title">{data.title}</span>
    </div>
  )

  if (data.empty && data.value == null && !data.rows?.length && !data.actions)
    return (
      <div className={`widget w-${size} w-bg-${config.bg}`} style={style}>
        {header}
        <div className="w-empty">{data.empty}</div>
      </div>
    )

  // ── Quick-add buttons
  if (data.actions)
    return (
      <div className={`widget w-${size} w-bg-${config.bg}`} style={style}>
        {size !== 'small' && header}
        <div className={`w-actions ${size}`}>
          {data.actions.map((a) => (
            <motion.button
              key={a.label}
              whileTap={editing ? undefined : { scale: 0.88 }}
              className="w-action"
              onClick={(e) => {
                if (editing) return
                e.stopPropagation()
                onAction?.(a.href)
              }}
              style={{ '--ac': a.color } as CSSProperties}
              aria-label={a.label}
            >
              <span>{a.emoji}</span>
              {size !== 'small' && <small>{a.label}</small>}
            </motion.button>
          ))}
        </div>
      </div>
    )

  const ring = data.progress != null && (
    <Ring v={data.progress} color={light ? '#fff' : data.tone ? tone : config.color} track={light ? 'rgba(255,255,255,.25)' : 'var(--card-3)'} size={size === 'small' ? 46 : 70} />
  )

  if (size === 'small')
    return (
      <div className={`widget w-small w-bg-${config.bg}`} style={style}>
        {header}
        <div className="w-grow" />
        {data.progress != null && <div className="w-ring-small">{ring}</div>}
        <div className={`w-value${valueStr.length > 11 ? ' sm' : ''}`}>{valueStr}</div>
        {data.sub && <div className="w-sub">{data.sub}</div>}
      </div>
    )

  const rows = data.rows ?? []
  const maxBar = Math.max(1, ...(data.bars ?? []).map((b) => b.v))
  const bars = data.bars && (
    <div className="w-bars">
      {data.bars.map((b, i) => (
        <div key={i} className="w-bar">
          <motion.i initial={{ height: 0 }} animate={{ height: `${(b.v / maxBar) * 100}%` }} transition={{ delay: i * 0.04, duration: 0.6 }} style={{ opacity: b.hi ? 1 : 0.55 }} />
          <small>{b.label}</small>
        </div>
      ))}
    </div>
  )
  const splitTotal = (data.split ?? []).reduce((s, x) => s + x.v, 0)
  const split = data.split && splitTotal > 0 && (
    <div className="w-split">
      {data.split.map((s) => (
        <motion.i key={s.label} initial={{ width: 0 }} animate={{ width: `${(s.v / splitTotal) * 100}%` }} transition={{ duration: 0.7 }} style={{ background: light ? undefined : s.color }} title={s.label} />
      ))}
    </div>
  )
  const rowList = (n: number) =>
    rows.slice(0, n).map((r, i) => (
      <div key={i} className="w-row">
        <span>{r.emoji}</span>
        <span className="w-row-l">{r.label}</span>
        <span className="w-row-v" style={r.signed && !light ? { color: r.value > 0 ? '#30D158' : r.value < 0 ? '#FF453A' : undefined } : undefined}>
          {money(r.value, r.signed)}
        </span>
      </div>
    ))

  if (size === 'medium')
    return (
      <div className={`widget w-medium w-bg-${config.bg}`} style={style}>
        <div className="w-col">
          {header}
          <div className="w-grow" />
          {valueStr && <div className={`w-value${valueStr.length > 12 ? ' sm' : ''}`}>{valueStr}</div>}
          {data.sub && <div className="w-sub">{data.sub}</div>}
          {split}
        </div>
        <div className="w-col right">
          {data.progress != null && !rows.length ? (
            <div className="w-center">{ring}</div>
          ) : data.bars && !rows.length ? (
            bars
          ) : rows.length ? (
            <div className="w-rows">{rowList(4)}</div>
          ) : (
            data.empty && <div className="w-empty">{data.empty}</div>
          )}
        </div>
      </div>
    )

  return (
    <div className={`widget w-large w-bg-${config.bg}`} style={style}>
      <div className="hstack" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0 }}>
          {header}
          {valueStr && <div className="w-value">{valueStr}</div>}
          {data.sub && <div className="w-sub">{data.sub}</div>}
        </div>
        {data.progress != null && ring}
      </div>
      {split && <div style={{ marginTop: 10 }}>{split}</div>}
      {bars && <div style={{ height: 90, marginTop: 12 }}>{bars}</div>}
      <div className="w-rows" style={{ marginTop: 10 }}>
        {rowList(data.bars ? 4 : 7)}
        {!rows.length && data.empty && <div className="w-empty">{data.empty}</div>}
      </div>
    </div>
  )
}

function Ring({ v, color, track, size }: { v: number; color: string; track: string; size: number }) {
  const sw = size / 7
  const r = (size - sw) / 2
  const c = 2 * Math.PI * r
  return (
    <svg width={size} height={size} style={{ transform: 'rotate(-90deg)', flexShrink: 0 }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={sw} />
      <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - Math.max(0, Math.min(1, v))) }} transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }} />
    </svg>
  )
}
