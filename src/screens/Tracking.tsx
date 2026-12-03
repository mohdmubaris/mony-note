import { TypeSheet, type CardKind } from '../components/TypeSheet'
import { WaterBar, WaterButton } from '../components/Water'
import { ScreenWidgets } from './Widgets'
import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../components/Icon'
import { AccountPill, AccountSwitcher, AccountsTip, PrivacyButton, TxRow, txTitle } from '../components/shared'
import { outsideBalance } from '../lib/insights'
import { Amount, Empty, Reveal, Screen, Sheet, spring } from '../components/ui'
import { totals } from '../lib/finance'
import { dayKey, getCurrency, num, prettyDay } from '../lib/format'
import { toBaseSync } from '../lib/fx'
import { useUI, type AppData } from '../store'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { summarizeAll } from '../lib/ledger'
import { KIND_META } from '../lib/spaces'
import { BillsStrip } from './Bills'
import { BellButton } from './Alerts'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function Tracking({ d }: { d: AppData }) {
  const { accountId, openTx, push } = useUI()
  const now = new Date()
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState<number | null>(null)
  const [q, setQ] = useState('')
  const [searching, setSearching] = useState(false)
  const [calOpen, setCalOpen] = useState(false)
  const [limit, setLimit] = useState(30)
  const sentinel = useRef<HTMLDivElement>(null)

  const accId = accountId === 'all' ? undefined : accountId
  const scoped = useMemo(
    () => (accId == null ? d.txs : d.txs.filter((x) => x.accountId === accId || x.toAccountId === accId)),
    [d.txs, accId],
  )
  const years = useMemo(() => {
    const ys = new Set(scoped.map((x) => +x.date.slice(0, 4)))
    ys.add(now.getFullYear())
    ys.add(year)
    const arr = [...ys].sort()
    const min = Math.min(...arr)
    const max = Math.max(...arr, now.getFullYear() + 1)
    return Array.from({ length: max - min + 1 }, (_, i) => min + i)
  }, [scoped, year, now])

  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase()
    return scoped.filter((x) => {
      if (!ql && +x.date.slice(0, 4) !== year) return false
      if (!ql && month != null && +x.date.slice(5, 7) - 1 !== month) return false
      if (!ql) return true
      const c = x.categoryId != null ? d.catMap.get(x.categoryId)?.name : ''
      return [x.note, x.merchant, c, txTitle(x, d), String(x.amount)].some((s) => s?.toLowerCase().includes(ql))
    })
  }, [scoped, year, month, q, d])

  const outside = useMemo(() => outsideBalance(d.accounts), [d.accounts])
  const t = useMemo(() => totals(filtered, accId, outside), [filtered, accId, outside])
  const [accOpen, setAccOpen] = useState(false)
  const groups = useMemo(() => {
    const m = new Map<string, typeof filtered>()
    for (const x of filtered) {
      const k = dayKey(x.date)
      if (!m.has(k)) m.set(k, [])
      m.get(k)!.push(x)
    }
    return [...m.entries()]
  }, [filtered])

  // infinite scroll: render more day-groups as you reach the bottom
  useEffect(() => {
    setLimit(30)
  }, [year, month, q, accountId])
  useEffect(() => {
    const el = sentinel.current
    if (!el) return
    const io = new IntersectionObserver((e) => e[0].isIntersecting && setLimit((l) => l + 30), { rootMargin: '600px' })
    io.observe(el)
    return () => io.disconnect()
  }, [groups.length])

  // investments: what my portfolio is worth now (More → Investments)
  const invested = useLiveQuery(async () => (await db.investments.toArray()).reduce((s, x) => s + toBaseSync(x.value || 0, x.currency, getCurrency()), 0), []) ?? 0
  const cards: CardDef[] = [
    { label: 'Expenses', v: t.expense, emoji: '💸', c: 'var(--red)', kind: 'expense' },
    { label: 'Balance', v: t.balance, emoji: '👛', c: 'var(--blue)', kind: 'balance' },
    { label: 'Income', v: t.income, emoji: '💰', c: 'var(--green)', kind: 'income' },
    { label: 'Investments', v: invested, emoji: '📈', c: 'var(--purple)', kind: 'investments' },
    { label: 'Withdrawals', v: t.withdrawal, emoji: '🏧', c: 'var(--orange)', kind: 'withdrawal' },
    { label: 'Savings', v: t.saving, emoji: '🐷', c: 'var(--purple)', kind: 'saving' },
  ]
  // tap a card: "Add …" + "History" (Investments opens the portfolio)
  const [cardOpen, setCardOpen] = useState<CardKind | null>(null)
  // Balance → the accounts hub (switch account, see every balance)
  const openCard = (k: CardDef['kind']) => (k === 'investments' ? push('investments') : k === 'balance' ? setAccOpen(true) : setCardOpen(k))

  return (
    <Screen
      title={month != null ? `${MONTHS[month]} ${year}` : 'Tracking'}
      left={<AccountPill d={d} />}
      right={
        <>
          <WaterButton d={d} />
          <PrivacyButton />
          <BellButton />
          <motion.button whileTap={{ scale: 0.88 }} className={`icon-btn${month != null ? ' accent' : ''}`} onClick={() => setCalOpen(true)} aria-label="Filter by month">
            <Icon name="calendar" />
          </motion.button>
          <motion.button whileTap={{ scale: 0.88 }} className={`icon-btn${searching ? ' accent' : ''}`} onClick={() => (setSearching((s) => !s), setQ(''))} aria-label="Search">
            <Icon name={searching ? 'close' : 'search'} />
          </motion.button>
        </>
      }
    >
      <AnimatePresence initial={false}>
        {searching && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: 'hidden' }}>
            <div style={{ position: 'relative', marginBottom: 14 }}>
              <Icon name="search" size={18} style={{ position: 'absolute', left: 14, top: 16, color: 'var(--text-2)' }} />
              <input autoFocus className="input" style={{ paddingLeft: 42 }} placeholder="Search notes, categories, amounts…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {!q && <Shortcuts d={d} />}

      {!q && (
        <div className="chips" style={{ marginBottom: 8, gap: 4 }}>
          {years.map((y) => (
            <button
              key={y}
              onClick={() => (setYear(y), setMonth(null))}
              style={{ position: 'relative', padding: '8px 16px', fontWeight: 650, fontSize: 16, color: y === year ? 'var(--accent)' : 'var(--text-2)' }}
            >
              {y}
              {y === year && <motion.i layoutId="yearline" transition={spring} style={{ position: 'absolute', left: 10, right: 10, bottom: 0, height: 3, borderRadius: 2, background: 'var(--accent)' }} />}
            </button>
          ))}
        </div>
      )}
      {/* months of that year: the cards below show just that month */}
      {!q && (
        <div className="month-row" role="tablist" aria-label="Month">
          <button className={`month-chip${month == null ? ' on' : ''}`} onClick={() => setMonth(null)}>
            All {year}
          </button>
          {MONTHS.map((m, i) => {
            const has = scoped.some((x) => +x.date.slice(0, 4) === year && +x.date.slice(5, 7) - 1 === i)
            return (
              <button key={m} className={`month-chip${month === i ? ' on' : ''}${has ? '' : ' empty'}`} onClick={() => setMonth(month === i ? null : i)}>
                {m}
              </button>
            )
          })}
        </div>
      )}

      {/* Summary cards – swipe on phone, grid on desktop */}
      <SummaryCards cards={cards} onOpen={openCard} />
      <AccountsTip d={d} onOpen={() => setAccOpen(true)} />
      <AccountSwitcher d={d} open={accOpen} onClose={() => setAccOpen(false)} />
      <WaterBar d={d} />
      <ScreenWidgets d={d} place="tracking" />
      <BillsStrip d={d} />
      <TypeSheet d={d} kind={cardOpen} txs={filtered} period={month != null ? `${MONTHS[month]} ${year}` : String(year)} accountId={accId} onClose={() => setCardOpen(null)} />

      {d.inbox.length > 0 && (
        <motion.button
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          whileTap={{ scale: 0.98 }}
          className="card glassy"
          onClick={() => push('inbox')}
          style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 14, marginTop: 14, textAlign: 'left', border: '1px solid color-mix(in srgb, var(--accent) 40%, transparent)' }}
        >
          <motion.span animate={{ rotate: [0, -12, 12, -6, 0] }} transition={{ duration: 0.8, repeat: Infinity, repeatDelay: 2.5 }} style={{ fontSize: 30 }}>
            ⚡
          </motion.span>
          <div className="grow">
            <div style={{ fontWeight: 700 }}>
              {d.inbox.length} new transaction{d.inbox.length > 1 ? 's' : ''} detected
            </div>
            <div className="muted" style={{ fontSize: 14 }}>
              Tap to tell us what {d.inbox.length > 1 ? 'they were' : 'it was'} for
            </div>
          </div>
          <span className="badge">{d.inbox.length}</span>
        </motion.button>
      )}

      {groups.length === 0 ? (
        <Empty
          emoji={q ? '🔍' : '🪙'}
          title={q ? 'Nothing found' : 'No transactions yet'}
          text={q ? 'Try another word or amount.' : 'Tap + to record your first income or expense. Every coin counts!'}
          action={
            !q && (
              <button className="btn primary" onClick={() => openTx()}>
                <Icon name="plus" /> Add transaction
              </button>
            )
          }
        />
      ) : (
        groups.slice(0, limit).map(([day, list], gi) => {
          const out = list.reduce((s, x) => s + (['expense', 'withdrawal', 'saving'].includes(x.type) ? x.amount : 0), 0)
          const inn = list.reduce((s, x) => s + (['income', 'deposit'].includes(x.type) ? x.amount : 0), 0)
          return (
            <Reveal key={day} delay={Math.min(gi, 6) * 0.03}>
              <div className="section-title" style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-2)', margin: '22px 8px 8px' }}>
                <span>{prettyDay(day)}</span>
                <span className="hstack num" style={{ gap: 10, fontSize: 14 }}>
                  {out > 0 && (
                    <span className="hstack amt" style={{ gap: 4 }}>
                      {num(out)} <Arrow up={false} />
                    </span>
                  )}
                  {inn > 0 && (
                    <span className="hstack amt" style={{ gap: 4 }}>
                      {num(inn)} <Arrow up />
                    </span>
                  )}
                </span>
              </div>
              <div className="list">
                <AnimatePresence initial={false}>
                  {list.map((x) => (
                    <TxRow key={x.id} x={x} d={d} accountId={accId} />
                  ))}
                </AnimatePresence>
              </div>
            </Reveal>
          )
        })
      )}
      <div ref={sentinel} style={{ height: 1 }} />

      <motion.button
        className="fab-acc"
        onClick={() => setAccOpen(true)}
        aria-label="Accounts"
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        whileTap={{ scale: 0.88 }}
        transition={spring}
      >
        <span aria-hidden>🏦</span>
      </motion.button>
      <motion.button
        className="fab"
        onClick={() => openTx()}
        aria-label="Add transaction"
        initial={{ scale: 0, rotate: -90 }}
        animate={{ scale: 1, rotate: 0 }}
        whileTap={{ scale: 0.88 }}
        whileHover={{ scale: 1.06 }}
        transition={spring}
      >
        <Icon name="plus" stroke={2.6} />
      </motion.button>

      <Sheet open={calOpen} onClose={() => setCalOpen(false)} title={String(year)}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
          {MONTHS.map((m, i) => {
            const has = scoped.some((x) => +x.date.slice(0, 4) === year && +x.date.slice(5, 7) - 1 === i)
            return (
              <motion.button
                key={m}
                whileTap={{ scale: 0.92 }}
                className="btn"
                style={{
                  background: month === i ? 'var(--accent)' : 'var(--card-2)',
                  color: month === i ? '#fff' : has ? 'var(--text)' : 'var(--text-3)',
                }}
                onClick={() => (setMonth(i), setCalOpen(false))}
              >
                {m}
              </motion.button>
            )
          })}
        </div>
        <button className="btn block mt" onClick={() => (setMonth(null), setCalOpen(false))}>
          Whole year
        </button>
      </Sheet>
    </Screen>
  )
}

function Arrow({ up }: { up: boolean }) {
  return (
    <span style={{ width: 20, height: 20, borderRadius: '50%', display: 'grid', placeItems: 'center', background: up ? 'var(--green)' : 'var(--red)', color: '#fff' }}>
      <Icon name={up ? 'arrowUp' : 'arrowDown'} size={13} stroke={3} />
    </span>
  )
}

export interface CardDef {
  label: string
  v: number
  emoji: string
  c: string
  kind: CardKind | 'investments'
}

export function SummaryCards({ cards, onOpen }: { cards: CardDef[]; onOpen?: (k: CardDef['kind']) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState(0)
  return (
    <>
      <div
        ref={ref}
        className="summary-scroll"
        onScroll={(e) => {
          const el = e.currentTarget
          const w = (el.firstElementChild as HTMLElement)?.offsetWidth || 1
          setPage(Math.round(el.scrollLeft / (w + 10)))
        }}
      >
        {cards.map((c, i) => (
          <motion.button
            type="button"
            key={c.label}
            className="card glassy summary-card"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            whileTap={{ scale: 0.95 }}
            onClick={() => onOpen?.(c.kind)}
            aria-label={`${c.label}: add or see history`}
          >
            <motion.div className="sc-emoji" whileHover={{ scale: 1.15, rotate: -6 }}>
              {c.emoji}
            </motion.div>
            <div className="sc-label">{c.label}</div>
            <div className="sc-value" style={{ color: c.kind === 'balance' && c.v < 0 ? 'var(--red)' : 'var(--text)' }}>
              <Amount value={c.v} cur={false} />
            </div>
            <i style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, background: c.c, opacity: 0.8 }} />
            {onOpen && <span className="summary-plus" style={{ background: c.c }}>+</span>}
          </motion.button>
        ))}
      </div>
      <div className="dots summary-dots">
        {Array.from({ length: Math.max(1, cards.length - 2) }, (_, i) => (
          <i key={i} className={i === Math.min(page, cards.length - 3) ? 'on' : ''} />
        ))}
      </div>
    </>
  )
}

/** Small one-tap shortcuts to the Friends ledger and shared groups (only when you have them) */
function Shortcuts({ d }: { d: AppData }) {
  const { setTab, push } = useUI()
  const spaces = useLiveQuery(() => db.spaces.toArray(), []) ?? []
  const sum = useMemo(() => summarizeAll(d.people, d.debts), [d.people, d.debts])
  const goals = d.goals.filter((g) => !g.done)
  return (
    <motion.div className="chips shortcuts" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
      <button className="sc" onClick={() => push('goals')}>
        <span className="sc-ic" style={{ background: '#30B0C7' }}>
          <Icon name="flag" size={14} stroke={2.4} />
        </span>
        {goals.length ? `Goals · ${goals.length}` : 'Savings goals'}
      </button>
      {d.people.length > 0 && (
        <button className="sc" onClick={() => setTab('friends')}>
          <span className="sc-ic" style={{ background: 'var(--green)' }}>
            <Icon name="people" size={14} stroke={2.4} />
          </span>
          Friends
          {sum.mixed ? (
            sum.byCur.map((t) => (
              <span key={t.cur} className="amt num" style={{ color: t.net >= 0 ? 'var(--green)' : 'var(--red)' }}>
                {t.net >= 0 ? '+' : '−'}
                {num(Math.abs(t.net), 0)} {t.cur}
              </span>
            ))
          ) : (
            <>
              {sum.get > 0 && <span className="amt num" style={{ color: 'var(--green)' }}>+{num(sum.get, 0)}</span>}
              {sum.give > 0 && <span className="amt num" style={{ color: 'var(--red)' }}>−{num(sum.give, 0)}</span>}
            </>
          )}
        </button>
      )}
      {spaces.map((s) => (
        <button key={s.id} className="sc" onClick={() => push('space', { id: s.id })}>
          <span className="sc-ic" style={{ background: KIND_META[s.kind]?.color ?? 'var(--accent)' }}>
            <Icon name={KIND_META[s.kind]?.icon ?? 'people'} size={14} stroke={2.4} />
          </span>
          {s.name}
        </button>
      ))}
    </motion.div>
  )
}
