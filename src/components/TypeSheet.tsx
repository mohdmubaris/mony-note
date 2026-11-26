import { AnimatePresence, motion } from 'framer-motion'
import { useMemo, useState } from 'react'
import { TYPE_META } from '../lib/format'
import { useUI, type AppData } from '../store'
import type { Transaction, TxType } from '../types'
import { Icon } from './Icon'
import { TxRow } from './shared'
import { Amount, Segmented, Sheet } from './ui'

export type CardKind = TxType | 'balance'

const WORDS: Record<CardKind, { add: string; title: string; empty: string; hint: string }> = {
  expense: { add: 'Add expense', title: 'Expenses', empty: 'No expenses yet in this period.', hint: 'What did you spend on?' },
  income: { add: 'Add income', title: 'Income', empty: 'No income yet in this period.', hint: 'Where did the money come from?' },
  deposit: { add: 'Add deposit', title: 'Deposits', empty: 'No deposits yet in this period.', hint: 'Money put in that is not income: cash in, a refund, a loan you received.' },
  withdrawal: { add: 'Add withdrawal', title: 'Withdrawals', empty: 'No withdrawals yet in this period.', hint: 'Money taken out that is not an expense: ATM cash, money you lent.' },
  saving: { add: 'Add saving', title: 'Savings', empty: 'Nothing saved yet in this period.', hint: 'Move money to your savings or a saving goal.' },
  transfer: { add: 'Add transfer', title: 'Transfers', empty: 'No transfers yet in this period.', hint: 'Move money between your own accounts.' },
  balance: { add: 'Add', title: 'Balance', empty: 'No transactions yet in this period.', hint: 'Record money in or out.' },
}

/**
 * Tapping a summary card (Income, Expenses, Balance …): two tabs —
 *  "Add income" (categories, one tap → amount keypad) and "History" (where it came from / went).
 */
export function TypeSheet({ d, kind, txs, period, accountId, onClose }: { d: AppData; kind: CardKind | null; txs: Transaction[]; period: string; accountId?: number; onClose: () => void }) {
  return (
    <Sheet open={!!kind} onClose={onClose} title={kind ? WORDS[kind].title : ''} full>
      {kind && <TypeBody key={kind} d={d} kind={kind} txs={txs} period={period} accountId={accountId} onClose={onClose} />}
    </Sheet>
  )
}

function TypeBody({ d, kind, txs, period, accountId, onClose }: { d: AppData; kind: CardKind; txs: Transaction[]; period: string; accountId?: number; onClose: () => void }) {
  const { openTx } = useUI()
  const [tab, setTab] = useState<'add' | 'history'>('add')
  const w = WORDS[kind]
  const add = (type: TxType, categoryId?: number) => {
    onClose()
    openTx({ type, ...(categoryId != null ? { categoryId } : {}) })
  }

  // history: this type only (balance = everything), newest first, grouped by month
  const list = useMemo(() => (kind === 'balance' ? txs : txs.filter((x) => x.type === kind)), [txs, kind])
  const total = list.reduce((s, x) => s + (kind === 'balance' ? 0 : x.amount), 0)
  const months = useMemo(() => {
    const m = new Map<string, Transaction[]>()
    for (const x of list) {
      const k = x.date.slice(0, 7)
      if (!m.has(k)) m.set(k, [])
      m.get(k)!.push(x)
    }
    return [...m.entries()]
  }, [list])
  // where it came from / went: top categories in this period
  const byCat = useMemo(() => {
    if (kind !== 'income' && kind !== 'expense') return []
    const m = new Map<number, number>()
    for (const x of list) if (x.categoryId != null) m.set(x.categoryId, (m.get(x.categoryId) ?? 0) + x.amount)
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4)
  }, [list, kind])

  // categories for one-tap adding: most used first
  const cats = useMemo(() => {
    if (kind !== 'income' && kind !== 'expense') return []
    const uses = new Map<number, number>()
    for (const x of d.txs) if (x.type === kind && x.categoryId != null) uses.set(x.categoryId, (uses.get(x.categoryId) ?? 0) + 1)
    return d.categories.filter((c) => c.kind === kind && !c.archived).sort((a, b) => (uses.get(b.id!) ?? 0) - (uses.get(a.id!) ?? 0) || a.name.localeCompare(b.name))
  }, [d.categories, d.txs, kind])

  return (
    <>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'add', label: kind === 'balance' ? 'Add' : w.add },
          { value: 'history', label: `History${list.length ? ` · ${list.length}` : ''}` },
        ]}
      />
      <AnimatePresence mode="wait" initial={false}>
        {tab === 'add' ? (
          <motion.div key="add" initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }} transition={{ duration: 0.18 }}>
            <p className="ts-hint">{w.hint}</p>
            {kind === 'balance' ? (
              <div className="ts-pick">
                {(['income', 'expense', 'deposit', 'withdrawal', 'saving', 'transfer'] as TxType[]).map((t) => (
                  <motion.button key={t} whileTap={{ scale: 0.95 }} className="ts-type" style={{ '--c': TYPE_META[t].color } as React.CSSProperties} onClick={() => add(t)}>
                    <span>{TYPE_META[t].emoji}</span>
                    {TYPE_META[t].label}
                  </motion.button>
                ))}
              </div>
            ) : cats.length ? (
              <>
                <div className="ts-cats">
                  {cats.map((c, i) => (
                    <motion.button
                      key={c.id}
                      className="ts-cat"
                      style={{ '--c': c.color } as React.CSSProperties}
                      initial={{ opacity: 0, scale: 0.85 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ delay: Math.min(i, 16) * 0.015 }}
                      whileTap={{ scale: 0.9 }}
                      onClick={() => add(kind as TxType, c.id)}
                    >
                      <span className="ts-ico">{c.emoji}</span>
                      <span className="ts-name">{c.name}</span>
                    </motion.button>
                  ))}
                </div>
                <button className="btn block mt" onClick={() => add(kind as TxType)}>
                  <Icon name="plus" size={18} /> More options
                </button>
              </>
            ) : (
              <motion.button whileTap={{ scale: 0.97 }} className="btn primary block" style={{ height: 58, fontSize: 17 }} onClick={() => add(kind as TxType)}>
                <span style={{ fontSize: 20 }}>{TYPE_META[kind as TxType].emoji}</span> {w.add}
              </motion.button>
            )}
          </motion.div>
        ) : (
          <motion.div key="history" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.18 }}>
            {kind !== 'balance' && (
              <div className="ts-total">
                <span className="muted">{period}</span>
                <b style={{ color: TYPE_META[kind as TxType].color }}>
                  <Amount value={total} animated={false} />
                </b>
              </div>
            )}
            {byCat.length > 0 && (
              <div className="ts-top">
                {byCat.map(([id, v]) => {
                  const c = d.catMap.get(id)
                  return (
                    <div key={id} className="ts-top-row">
                      <span>
                        {c?.emoji} {c?.name}
                      </span>
                      <i>
                        <motion.b initial={{ width: 0 }} animate={{ width: `${(v / total) * 100}%` }} transition={{ duration: 0.6 }} style={{ background: c?.color }} />
                      </i>
                      <Amount value={v} animated={false} />
                    </div>
                  )
                })}
              </div>
            )}
            {list.length === 0 ? (
              <div className="muted center" style={{ padding: '36px 0' }}>
                {w.empty}
                <div className="mt">
                  <button className="btn sm primary" onClick={() => setTab('add')}>
                    <Icon name="plus" size={16} /> {w.add}
                  </button>
                </div>
              </div>
            ) : (
              months.map(([m, rows]) => (
                <div key={m}>
                  <div className="section-title sm">{new Date(m + '-01T00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</div>
                  <div className="list">
                    {rows.map((x) => (
                      <TxRow key={x.id} x={x} d={d} accountId={accountId} />
                    ))}
                  </div>
                </div>
              ))
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
