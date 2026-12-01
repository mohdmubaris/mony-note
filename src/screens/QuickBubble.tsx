import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Glass, useWater } from '../components/Water'
import { db, ensureSeed } from '../db'
import { dayKey, todayISO } from '../lib/format'
import { drink, fmtWater, waterSettings } from '../lib/water'
import { fmt, widgetExtras } from '../lib/widgets'
import { useAppearance, useData, useTheme } from '../store'
import { currentPlan } from '../lib/plan'
import { LockedMini } from './Pro'
import type { ThemeMode } from '../types'

type Bridge = {
  bubbleExpand: (open: boolean) => void
  bubbleDrag: (phase: 'start' | 'move' | 'end', dx: number, dy: number) => void
  closeBubble: () => void
  openMain: () => void
  onBubble: (cb: (open: boolean) => void) => () => void
}
const bridge = () => (window as unknown as { electron?: Bridge }).electron

/**
 * Windows: a small floating coin you can drag anywhere on the desktop.
 * Click it → a quick panel: amount, category, Enter. Water + glasses too. Ctrl+Alt+M opens it from anywhere.
 */
export function QuickBubble() {
  useEffect(() => {
    ensureSeed()
    document.documentElement.classList.add('widget-window', 'bubble-window')
  }, [])
  const d = useData()
  useTheme(d?.settings.theme as ThemeMode | undefined)
  useAppearance(d?.settings)
  const [open, setOpen] = useState(false)
  const logs = useWater()
  const [locked, setLocked] = useState(false)
  useEffect(() => {
    if (d) currentPlan().then((p) => setLocked(p.status === 'locked'))
  }, [d])

  useEffect(() => bridge()?.onBubble((o) => setOpen(o)), [])
  const expand = (o: boolean) => {
    setOpen(o)
    bridge()?.bubbleExpand(o)
  }

  // drag: move the window with the pointer; a click without movement opens the panel
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('input, button:not(.qb-coin), select, textarea')) return
    drag.current = { x: e.screenX, y: e.screenY, moved: false }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    bridge()?.bubbleDrag('start', 0, 0)
  }
  const onMove = (e: React.PointerEvent) => {
    const g = drag.current
    if (!g) return
    const dx = e.screenX - g.x
    const dy = e.screenY - g.y
    if (!g.moved && Math.hypot(dx, dy) < 4) return
    g.moved = true
    bridge()?.bubbleDrag('move', dx, dy)
  }
  const onUp = () => {
    const g = drag.current
    drag.current = null
    bridge()?.bubbleDrag('end', 0, 0)
    if (g && !g.moved && !open) expand(true)
  }

  if (!d) return null
  const w = waterSettings(d.settings)
  const today = dayKey(todayISO())
  const drunk = logs.filter((x) => dayKey(new Date(x.at).toISOString()) === today).reduce((s, x) => s + x.ml, 0)
  const pct = w.show ? Math.min(1, drunk / w.goal) : 0

  return (
    <div className={`qb${open ? ' open' : ''}`} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
      <AnimatePresence mode="wait" initial={false}>
        {!open ? (
          <motion.button key="coin" className="qb-coin" title="Money Note — click to add, drag to move" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} whileHover={{ scale: 1.08 }}>
            {w.show && (
              <svg className="qb-ring" viewBox="0 0 64 64">
                <circle cx="32" cy="32" r="29" />
                <motion.circle cx="32" cy="32" r="29" className="on" initial={{ pathLength: 0 }} animate={{ pathLength: pct }} transition={{ type: 'spring', stiffness: 60, damping: 14 }} />
              </svg>
            )}
            <span>＋</span>
          </motion.button>
        ) : (
          <motion.div key="panel" className="qb-panel glass" initial={{ opacity: 0, scale: 0.92, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.92 }} transition={{ type: 'spring', stiffness: 380, damping: 30 }}>
            {locked ? <LockedMini /> : <Panel d={d} drunk={drunk} onClose={() => expand(false)} />}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function Panel({ d, drunk, onClose }: { d: NonNullable<ReturnType<typeof useData>>; drunk: number; onClose: () => void }) {
  const [type, setType] = useState<'expense' | 'income'>('expense')
  const [amount, setAmount] = useState('')
  const [cat, setCat] = useState<number | undefined>()
  const [note, setNote] = useState('')
  const [saved, setSaved] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const w = waterSettings(d.settings)
  const x = useMemo(() => widgetExtras(d, !!d.settings.widgetHide), [d])

  // favourites first, then the rest
  const cats = useMemo(() => {
    const fav = x.favorites.filter((f) => f.type === type).map((f) => f.id)
    const all = d.categories.filter((c) => c.kind === type && !c.archived).sort((a, b) => a.order - b.order)
    return [...all.filter((c) => fav.includes(c.id!)).sort((a, b) => fav.indexOf(a.id!) - fav.indexOf(b.id!)), ...all.filter((c) => !fav.includes(c.id!))].slice(0, 12)
  }, [d.categories, x.favorites, type])
  useEffect(() => {
    setCat(cats[0]?.id)
    input.current?.focus()
  }, [type, cats])

  const account = d.accounts.find((a) => !a.archived && !a.excludeFromSpendable) ?? d.accounts[0]
  const save = async () => {
    const a = Number(amount.replace(',', '.'))
    if (!(a > 0) || a > 1e9 || !account) return input.current?.focus()
    const now = new Date()
    const z = (n: number) => String(n).padStart(2, '0')
    await db.transactions.add({
      type,
      amount: a,
      date: `${now.getFullYear()}-${z(now.getMonth() + 1)}-${z(now.getDate())}T${z(now.getHours())}:${z(now.getMinutes())}`,
      categoryId: cat,
      accountId: account.id!,
      note: note.trim() || undefined,
      source: 'manual',
      createdAt: Date.now(),
    })
    const c = d.catMap.get(cat ?? -1)
    setSaved(`${c?.emoji ?? '✓'} ${fmt(a)} saved`)
    setAmount('')
    setNote('')
    input.current?.focus()
    setTimeout(() => setSaved(null), 1800)
  }

  return (
    <>
      <div className="qb-head" title="Drag to move">
        <b>Quick add</b>
        <span className="muted">{x.todayX.spent} today</span>
        <button className="qb-x" onClick={onClose} aria-label="Minimise" title="Back to the bubble">
          –
        </button>
      </div>

      <div className="qb-type">
        {(['expense', 'income'] as const).map((t) => (
          <button key={t} className={type === t ? `on ${t}` : ''} onClick={() => setType(t)}>
            {t === 'expense' ? '💸 Expense' : '💰 Income'}
          </button>
        ))}
      </div>

      <input
        ref={input}
        className="input qb-amount"
        inputMode="decimal"
        placeholder={`${d.settings.currency ?? ''} 0`}
        value={amount}
        onChange={(e) => setAmount(e.target.value.replace(/[^0-9.,]/g, ''))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save()
          if (e.key === 'Escape') onClose()
        }}
        autoFocus
      />
      <div className="qb-cats">
        {cats.map((c) => (
          <button key={c.id} className={cat === c.id ? 'on' : ''} onClick={() => setCat(c.id)} title={c.name}>
            <span>{c.emoji}</span>
            {c.name}
          </button>
        ))}
      </div>
      <input className="input qb-note" placeholder="Note (optional)" value={note} maxLength={80} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
      <button className={`btn primary block qb-save ${type}`} onClick={save}>
        Save · Enter
      </button>
      <AnimatePresence>
        {saved && (
          <motion.div className="qb-saved" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            {saved}
          </motion.div>
        )}
      </AnimatePresence>

      {w.show && (
        <div className="qb-water">
          <Glass pct={drunk / w.goal} size={30} />
          <div className="grow">
            <b>{fmtWater(drunk, w.unit)}</b>
            <span className="muted"> / {fmtWater(w.goal, w.unit)}</span>
          </div>
          {w.sizes.slice(0, 2).map((ml) => (
            <button key={ml} className="qb-wbtn" onClick={() => drink(ml)}>
              +{ml}
            </button>
          ))}
        </div>
      )}
      <button className="link qb-open" onClick={() => bridge()?.openMain()}>
        Open Money Note ↗
      </button>
    </>
  )
}
