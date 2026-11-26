import { AnimatePresence, motion } from 'framer-motion'
import { useMemo, useRef, useState } from 'react'
import { budgetRange, budgetSpent } from '../lib/finance'
import { TYPE_META } from '../lib/format'
import { BudgetSheet } from '../screens/Budgets'
import type { AppData } from '../store'
import type { Budget, Category, TxType } from '../types'
import { CategorySheet } from './CategorySheet'
import { Icon } from './Icon'
import { Segmented, Sheet } from './ui'

/**
 * Step 1 of adding money: choose what it was for.
 * Round icons A–Z, "+" to create a missing one, search, and each category's budget as a ring.
 * Press and hold a category to set its budget or edit it.
 */
export function CategoryPicker({
  d,
  kind,
  onKind,
  onPick,
  onOther,
  selectedId,
  padOpen,
}: {
  d: AppData
  kind: 'expense' | 'income'
  selectedId?: number
  padOpen?: boolean
  onKind: (k: 'expense' | 'income') => void
  onPick: (c: Category) => void
  onOther: (t: TxType) => void
}) {
  const [q, setQ] = useState('')
  const [searching, setSearching] = useState(false)
  const [newCat, setNewCat] = useState<Partial<Category> | null>(null)
  const [menu, setMenu] = useState<Category | null>(null)
  const [editCat, setEditCat] = useState<Partial<Category> | null>(null)
  const [budget, setBudget] = useState<Partial<Budget> | null>(null)

  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    return d.categories
      .filter((c) => c.kind === kind && !c.archived && (!s || c.name.toLowerCase().includes(s)))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [d.categories, kind, q])

  // budget progress per category (single-category budgets)
  const budgets = useMemo(() => {
    const m = new Map<number, { b: Budget; pct: number }>()
    for (const b of d.budgets)
      if (b.categoryIds.length === 1 && b.amount) m.set(b.categoryIds[0], { b, pct: budgetSpent(b, d.txs, budgetRange(b)) / b.amount })
    return m
  }, [d.budgets, d.txs])

  return (
    <div className={`catpick${padOpen ? ' pad-open' : ''}`}>
      <Segmented
        value={kind}
        onChange={(k) => (onKind(k), setQ(''))}
        options={[
          { value: 'expense', label: 'Expense' },
          { value: 'income', label: 'Income' },
        ]}
      />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={kind} className="catpick-grid" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}>
          {list.map((c, i) => (
            <CatTile key={c.id} c={c} i={i} on={selectedId === c.id} budget={budgets.get(c.id!)} onPick={() => onPick(c)} onHold={() => setMenu(c)} />
          ))}
          {!q && (
            <motion.button className="catpick-item" whileTap={{ scale: 0.92 }} onClick={() => setNewCat({ kind })} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }}>
              <span className="catpick-circle add">
                <Icon name="plus" size={30} stroke={2.2} />
              </span>
              <span className="catpick-label">New</span>
            </motion.button>
          )}
          {q && !list.length && (
            <div className="catpick-empty">
              <p className="muted">No category called “{q}”.</p>
              <button className="btn primary" onClick={() => setNewCat({ kind, name: q.trim() })}>
                <Icon name="plus" size={18} /> Create “{q.trim()}”
              </button>
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      <p className="catpick-hint">Press and hold a category to set its budget or edit it.</p>
      <div className="catpick-other">
        <span className="muted">Or record</span>
        {(['deposit', 'withdrawal', 'transfer', 'saving'] as TxType[]).map((t) => (
          <button key={t} className="chip" style={{ '--c': TYPE_META[t].color } as React.CSSProperties} onClick={() => onOther(t)}>
            {TYPE_META[t].emoji} {TYPE_META[t].label}
          </button>
        ))}
      </div>

      {/* floating search pill */}
      <motion.div className={`catpick-search${searching ? ' open' : ''}`} layout transition={{ type: 'spring', stiffness: 500, damping: 38 }}>
        {searching ? (
          <>
            <Icon name="search" size={18} />
            <input autoFocus placeholder={`Search ${kind} categories`} value={q} onChange={(e) => setQ(e.target.value)} />
            <button aria-label="Close search" onClick={() => (setSearching(false), setQ(''))}>
              <Icon name="close" size={16} />
            </button>
          </>
        ) : (
          <button className="catpick-search-btn" onClick={() => setSearching(true)}>
            <Icon name="search" size={18} /> Search
          </button>
        )}
      </motion.div>

      <CategorySheet edit={newCat} onClose={() => setNewCat(null)} onCreated={(id) => setTimeout(() => {
        const c = d.categories.find((x) => x.id === id)
        onPick(c ?? ({ id, kind, name: newCat?.name ?? '', emoji: '🏷️', color: '#0A84FF', order: 0 } as Category))
      }, 0)} />
      <CategorySheet edit={editCat} onClose={() => setEditCat(null)} />
      <BudgetSheet d={d} edit={budget} onClose={() => setBudget(null)} />

      {/* press-and-hold menu */}
      <Sheet open={!!menu} onClose={() => setMenu(null)} title={menu ? `${menu.emoji} ${menu.name}` : ''}>
        {menu && (
          <div className="vstack">
            {menu.kind === 'expense' && (
              <button
                className="btn block primary"
                onClick={() => {
                  const has = budgets.get(menu.id!)
                  setBudget(has ? has.b : { categoryIds: [menu.id!], period: 'monthly' })
                  setMenu(null)
                }}
              >
                🎯 {budgets.has(menu.id!) ? 'Edit budget' : 'Set a budget'}
              </button>
            )}
            <button className="btn block" onClick={() => (setEditCat(menu), setMenu(null))}>
              <Icon name="edit" size={18} /> Edit name, icon & color
            </button>
            <button className="btn block" onClick={() => (onPick(menu), setMenu(null))}>
              Use {menu.name}
            </button>
          </div>
        )}
      </Sheet>
    </div>
  )
}

function CatTile({ c, i, on, budget, onPick, onHold }: { c: Category; i: number; on?: boolean; budget?: { b: Budget; pct: number }; onPick: () => void; onHold: () => void }) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const held = useRef(false)
  const start = () => {
    held.current = false
    timer.current = setTimeout(() => {
      held.current = true
      if ('vibrate' in navigator) navigator.vibrate?.(15)
      onHold()
    }, 480)
  }
  const cancel = () => timer.current && clearTimeout(timer.current)
  const pct = budget ? Math.min(1, budget.pct) : 0
  const ringColor = !budget ? '' : budget.pct > 1 ? 'var(--red)' : budget.pct > 0.8 ? 'var(--orange)' : 'var(--green)'
  const R = 37
  const C = 2 * Math.PI * R
  return (
    <motion.button
      className={`catpick-item${on ? ' on' : ''}`}
      style={{ '--c': c.color } as React.CSSProperties}
      whileTap={{ scale: 0.92 }}
      initial={{ opacity: 0, scale: 0.85 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay: Math.min(i, 24) * 0.012, type: 'spring', stiffness: 500, damping: 30 }}
      onPointerDown={start}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onContextMenu={(e) => (e.preventDefault(), onHold())}
      onClick={() => !held.current && onPick()}
      aria-label={budget ? `${c.name}, budget ${Math.round(budget.pct * 100)}% used` : c.name}
    >
      <span className="catpick-circle" style={{ '--c': c.color } as React.CSSProperties}>
        {budget && (
          <svg className="catpick-ring" viewBox="0 0 80 80" aria-hidden="true">
            <circle cx="40" cy="40" r={R} className="track" />
            <motion.circle cx="40" cy="40" r={R} stroke={ringColor} strokeDasharray={C} initial={{ strokeDashoffset: C }} animate={{ strokeDashoffset: C * (1 - pct) }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }} />
          </svg>
        )}
        <span className="catpick-emoji">{c.emoji}</span>
      </span>
      <span className="catpick-label">{c.name}</span>
    </motion.button>
  )
}
