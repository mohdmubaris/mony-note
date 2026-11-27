import { getCurrency } from '../lib/format'
import { PieChart } from '../components/PieChart'
import { motion } from 'framer-motion'
import { useMemo, useState } from 'react'
import { Icon } from '../components/Icon'
import { AccountPill, PrivacyButton } from '../components/shared'
import { Amount, Reveal, Ring, Screen, Segmented } from '../components/ui'
import { budgetSpent, inRange, budgetRange, periodRange, previousRange, recommendedDaily, totals } from '../lib/finance'
import { compact, money } from '../lib/format'
import { detectSubscriptions, safeToSpend } from '../lib/insights'
import { myDueDebts } from '../lib/ledger'
import { useUI, type AppData } from '../store'
import { SafeSetupSheet } from '../components/SafeSetup'
import { LedgerCard } from './Friends'
import { BellButton } from './Alerts'
import { BillsStrip } from './Bills'
import { WidgetGrid } from './Widgets'

type Period = 'week' | 'month' | 'year' | 'all'

export function Overview({ d }: { d: AppData }) {
  const { accountId, push, setTab } = useUI()
  const accId = accountId === 'all' ? undefined : accountId
  const scoped = useMemo(() => (accId == null ? d.txs : d.txs.filter((x) => x.accountId === accId || x.toAccountId === accId)), [d.txs, accId])
  const opening = accId == null ? d.accounts.reduce((s, a) => s + (a.archived ? 0 : a.openingBalance), 0) : d.accMap.get(accId)?.openingBalance ?? 0
  const all = useMemo(() => totals(scoped, accId), [scoped, accId])
  const subs = useMemo(() => detectSubscriptions(d.txs), [d.txs])
  const [setup, setSetup] = useState(false)
  const safe = useMemo(() => safeToSpend(d.accounts, d.txs, d.planned, d.goals, subs, myDueDebts(d.people, d.debts), d.settings.safePlan as never), [d, subs])

  return (
    <Screen title="Overview" left={<AccountPill d={d} />} right={<><PrivacyButton /><BellButton /></>} wide>
      <div className="ov-grid">
        {d.widgets.some((w) => w.pinned) ? (
          <Reveal className="span-2">
            <div className="section-title" style={{ marginTop: 0 }}>
              My widgets <button className="link" onClick={() => push('widgets')}>Edit</button>
            </div>
            <WidgetGrid d={d} list={d.widgets.filter((w) => w.pinned)} />
          </Reveal>
        ) : (
          <Reveal className="span-2">
            <motion.button whileTap={{ scale: 0.98 }} className="card hstack" onClick={() => push('widgets')} style={{ width: '100%', gap: 12, textAlign: 'left', padding: '12px 16px' }}>
              <span style={{ fontSize: 24 }}>🧩</span>
              <span className="grow">
                <b>Add widgets</b>
                <span className="muted" style={{ fontSize: 14 }}> · build your own money dashboard</span>
              </span>
              <Icon name="chev" style={{ color: 'var(--text-3)' }} />
            </motion.button>
          </Reveal>
        )}
        <Reveal className="span-2">
          <BillsStrip d={d} />
        </Reveal>
        <Reveal className="span-2">
          <SafePulse safe={safe} onOpen={() => push('safe')} />
          {!d.settings.safeSetupDone && (
            <motion.button whileTap={{ scale: 0.98 }} className="safe-setup-cta" onClick={() => setSetup(true)}>
              <span className="ic">
                <Icon name="pulse" size={18} />
              </span>
              <span className="grow">
                <b>Set your daily spending</b> · takes 10 seconds
              </span>
              <Icon name="chev" size={18} />
            </motion.button>
          )}
          <SafeSetupSheet open={setup} onClose={() => setSetup(false)} plan={d.settings.safePlan as never} />
        </Reveal>

        <Reveal>
          <div className="section-title">Summary</div>
          <SummaryPager
            pages={[
              [
                { label: 'Total Balance', v: all.balance + opening, c: all.balance + opening < 0 ? 'var(--red)' : 'var(--green)', big: true, ic: '=' },
                { label: 'Total Income', v: all.income, c: 'var(--green)', ic: '+' },
                { label: 'Total Expenses', v: all.expense, c: 'var(--red)', ic: '−' },
              ],
              [
                { label: 'Deposits', v: all.deposit, c: 'var(--teal)', big: true, ic: '↙' },
                { label: 'Withdrawals', v: all.withdrawal, c: 'var(--orange)', ic: '↗' },
                { label: 'Savings', v: all.saving, c: 'var(--purple)', ic: '★' },
              ],
              [
                { label: 'Average daily spend (30d)', v: avgDaily(scoped), c: 'var(--orange)', big: true, ic: '~' },
                { label: 'Transactions', v: all.count, c: 'var(--blue)', ic: '#', plain: true },
                { label: 'Tax paid (receipts)', v: scoped.reduce((s, x) => s + (x.tax ?? 0), 0), c: 'var(--text-2)', ic: '%' },
              ],
            ]}
            onMore={() => push('month')}
          />
        </Reveal>

        <Reveal delay={0.05}>
          <div className="section-title">
            Current Budgets <button className="link" onClick={() => setTab('budgets')}>See all</button>
          </div>
          <BudgetsCard d={d} />
        </Reveal>

        <Reveal>
          <CategoriesCard d={d} txs={scoped} />
        </Reveal>

        <Reveal className="span-2">
          <div className="section-title">Cash flow · last 6 months</div>
          <TrendChart d={d} txs={scoped} />
        </Reveal>

        <Reveal delay={0.05}>
          {d.people.length > 0 && (
            <>
              <div className="section-title">
                Friends <button className="link" onClick={() => setTab('friends')}>Open</button>
              </div>
              <LedgerCard d={d} />
            </>
          )}
          <div className="section-title">
            Recurring & subscriptions <button className="link" onClick={() => push('subscriptions')}>Details</button>
          </div>
          <SubsCard subs={subs} onOpen={() => push('subscriptions')} />
          <div className="section-title">Past Budgets</div>
          <PastBudgets d={d} />
        </Reveal>
      </div>
    </Screen>
  )
}

function avgDaily(txs: AppData['txs']) {
  const since = Date.now() - 30 * 86400000
  return txs.filter((x) => x.type === 'expense' && new Date(x.date).getTime() >= since).reduce((s, x) => s + x.amount, 0) / 30
}

// ───────── Safe-to-Spend pulse ─────────
function SafePulse({ safe, onOpen }: { safe: ReturnType<typeof safeToSpend>; onOpen: () => void }) {
  const color = safe.status === 'good' ? 'var(--green)' : safe.status === 'tight' ? 'var(--orange)' : 'var(--red)'
  const pct = safe.perDay > 0 ? Math.max(0, safe.leftToday) / safe.perDay : 0
  return (
    <motion.button whileTap={{ scale: 0.985 }} onClick={onOpen} className="card glassy" style={{ width: '100%', textAlign: 'left', display: 'flex', gap: 'clamp(12px, 4vw, 20px)', alignItems: 'center', padding: 'clamp(14px, 4vw, 20px)' }}>
      <div style={{ position: 'relative' }}>
        <motion.div
          style={{ position: 'absolute', inset: 8, borderRadius: '50%', background: color, filter: 'blur(18px)' }}
          animate={{ opacity: [0.15, 0.4, 0.15], scale: [0.9, 1.05, 0.9] }}
          transition={{ duration: safe.status === 'over' ? 0.9 : 1.8, repeat: Infinity, ease: 'easeInOut' }}
        />
        <Ring value={pct} size={104} stroke={10} color={color}>
          <div>
            <Icon name="pulse" size={26} style={{ color }} />
            <div style={{ fontSize: 13, fontWeight: 700, color }}>{Math.round(pct * 100)}%</div>
          </div>
        </Ring>
      </div>
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="hstack" style={{ gap: 8 }}>
          <span style={{ fontSize: 13, fontWeight: 700, letterSpacing: '.05em', textTransform: 'uppercase', color: 'var(--text-2)' }}>Safe to spend today</span>
        </div>
        <div style={{ fontSize: 'clamp(24px, 7vw, 36px)', fontWeight: 800, letterSpacing: '-0.03em', color, fontFamily: 'var(--font-display)', margin: '2px 0', lineHeight: 1.15 }}>
          <Amount value={Math.max(0, safe.leftToday)} />
        </div>
        <div className="muted" style={{ fontSize: 14, lineHeight: 1.45 }}>
          {safe.status === 'over' ? (
            safe.safeThisMonth <= 0 ? (
              safe.upcomingBills + safe.goalReserve === 0 ? (
                <>No spending money set yet. Tap below to set how much you can spend this month.</>
              ) : (
                <>Upcoming bills & goals need more than you have. Try to spend nothing extra.</>
              )
            ) : (
              <>You went over today by <Amount value={-safe.leftToday} animated={false} />. Tomorrow adjusts automatically.</>
            )
          ) : safe.plan.mode === 'monthly' ? (
            <>
              <Amount value={safe.perDay} animated={false} />/day for {safe.daysLeft} days · <Amount value={Math.max(0, safe.safeThisMonth)} animated={false} /> left this month
            </>
          ) : safe.plan.mode === 'daily' ? (
            <>
              Daily plan <Amount value={safe.perDay} animated={false} /> · spent today <Amount value={safe.spentToday} animated={false} />
            </>
          ) : (
            <>
              <Amount value={safe.perDay} animated={false} />/day for {safe.daysLeft} days · after <Amount value={safe.upcomingBills} animated={false} /> bills
              {safe.goalReserve > 0 && <> & <Amount value={safe.goalReserve} animated={false} /> for goals</>}
            </>
          )}
        </div>
      </div>
      <Icon name="chev" style={{ color: 'var(--text-3)', flexShrink: 0 }} />
    </motion.button>
  )
}

// ───────── Summary pager ─────────
interface Stat {
  label: string
  v: number
  c: string
  big?: boolean
  ic: string
  plain?: boolean
}
function SummaryPager({ pages, onMore }: { pages: Stat[][]; onMore: () => void }) {
  const [p, setP] = useState(0)
  return (
    <div className="card">
      <div style={{ overflow: 'hidden' }}>
        <motion.div
          style={{ display: 'flex' }}
          animate={{ x: `${-p * 100}%` }}
          transition={{ type: 'spring', stiffness: 300, damping: 34 }}
          drag="x"
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.25}
          onDragEnd={(_, i) => {
            if (i.offset.x < -50) setP((x) => Math.min(pages.length - 1, x + 1))
            if (i.offset.x > 50) setP((x) => Math.max(0, x - 1))
          }}
        >
          {pages.map((page, pi) => (
            <div key={pi} style={{ minWidth: '100%', padding: '2px 2px' }}>
              {page
                .filter((s) => s.big)
                .map((s) => (
                  <div key={s.label}>
                    <StatLabel s={s} />
                    <div style={{ fontSize: 30, fontWeight: 800, color: s.c, letterSpacing: '-0.02em', margin: '4px 0 16px 36px' }}>
                      <Amount value={s.v} />
                    </div>
                  </div>
                ))}
              <div className="grid-2">
                {page
                  .filter((s) => !s.big)
                  .map((s) => (
                    <div key={s.label}>
                      <StatLabel s={s} />
                      <div style={{ fontSize: 20, fontWeight: 650, margin: '4px 0 0 36px' }}>
                        {s.plain ? <span className="num">{s.v}</span> : <Amount value={s.v} cur={false} />}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          ))}
        </motion.div>
      </div>
      <div className="dots">
        {pages.map((_, i) => (
          <button key={i} onClick={() => setP(i)} aria-label={`Page ${i + 1}`} style={{ padding: 2 }}>
            <i className={i === p ? 'on' : ''} style={{ display: 'block', width: 8, height: 8, borderRadius: '50%', background: i === p ? 'var(--text)' : 'var(--text-3)', transition: 'background .25s' }} />
          </button>
        ))}
      </div>
      <div className="center" style={{ marginTop: 14 }}>
        <motion.button whileTap={{ scale: 0.95 }} className="chip" style={{ color: 'var(--accent)' }} onClick={onMore}>
          <Icon name="more" size={20} /> More Details
        </motion.button>
      </div>
    </div>
  )
}
function StatLabel({ s }: { s: Stat }) {
  return (
    <div className="hstack" style={{ gap: 10 }}>
      <span style={{ width: 26, height: 26, borderRadius: '50%', background: s.c, color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 15 }}>{s.ic}</span>
      <span className="muted" style={{ fontSize: 16 }}>
        {s.label}
      </span>
    </div>
  )
}

// ───────── Budgets ─────────
function BudgetsCard({ d }: { d: AppData }) {
  const { setTab } = useUI()
  let budgeted = 0
  let spent = 0
  let rec = 0
  for (const b of d.budgets) {
    const r = budgetRange(b)
    const s = budgetSpent(b, d.txs, r)
    budgeted += b.amount
    spent += s
    rec += recommendedDaily(b.amount - s, r)
  }
  const left = budgeted - spent
  const pct = budgeted ? spent / budgeted : 0
  if (!d.budgets.length)
    return (
      <button className="card" style={{ width: '100%', textAlign: 'center', padding: 28 }} onClick={() => setTab('budgets')}>
        <div style={{ fontSize: 40 }}>🎯</div>
        <div style={{ fontWeight: 700, marginTop: 6 }}>Set your first budget</div>
        <div className="muted" style={{ fontSize: 14, marginTop: 4 }}>
          Know exactly how much you can spend each day
        </div>
      </button>
    )
  return (
    <div className="card" style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: 20, alignItems: 'center' }}>
      <div className="vstack" style={{ alignItems: 'center', gap: 8 }}>
        <Ring value={pct} size={112} color={pct > 1 ? 'var(--red)' : pct > 0.8 ? 'var(--orange)' : 'var(--green)'}>
          <span style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-2)' }}>{Math.round(pct * 100)}%</span>
        </Ring>
        <div className="center">
          <div style={{ color: 'var(--red)', fontWeight: 700, fontSize: 18 }}>
            <Amount value={spent} />
          </div>
          <div className="muted" style={{ fontSize: 14 }}>
            Spent
          </div>
        </div>
      </div>
      <div>
        <div style={{ fontSize: 21, fontWeight: 650 }}>
          <Amount value={Math.max(0, rec)} />
        </div>
        <div className="muted" style={{ fontSize: 15, marginBottom: 14 }}>
          Recommended today
        </div>
        <div style={{ height: 1, background: 'var(--sep)', marginBottom: 14 }} />
        <div style={{ fontSize: 21, fontWeight: 700, color: left < 0 ? 'var(--red)' : 'var(--green)' }}>
          <Amount value={left} />
        </div>
        <div className="muted" style={{ fontSize: 15 }}>
          {left < 0 ? 'Over budget' : 'Left'}
        </div>
      </div>
    </div>
  )
}

function PastBudgets({ d }: { d: AppData }) {
  let budgeted = 0
  let spent = 0
  for (const b of d.budgets) {
    // previous 6 periods
    let ref = new Date()
    for (let i = 0; i < 6; i++) {
      const r = previousRange(b.period, ref)
      if (r[1].getTime() <= b.createdAt - 366 * 86400000) break
      const s = budgetSpent(b, d.txs, r)
      if (s > 0 || r[0].getTime() >= b.createdAt) {
        budgeted += b.amount
        spent += s
      }
      ref = r[0]
    }
  }
  if (!budgeted) return <div className="card muted center" style={{ fontSize: 14 }}>Past budget results appear here after your first full period.</div>
  const pct = spent / budgeted
  return (
    <div className="card" style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: 20, alignItems: 'center' }}>
      <div className="vstack" style={{ alignItems: 'center', gap: 8 }}>
        <Ring value={pct} size={100} color="var(--green)">
          <span style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-2)' }}>{Math.round(pct * 100)}%</span>
        </Ring>
        <div className="center">
          <div style={{ color: 'var(--red)', fontWeight: 700 }}>
            <Amount value={spent} />
          </div>
          <div className="muted" style={{ fontSize: 13 }}>
            Spent
          </div>
        </div>
      </div>
      <div>
        <div style={{ fontSize: 20, fontWeight: 650 }}>
          <Amount value={budgeted} />
        </div>
        <div className="muted" style={{ marginBottom: 12 }}>
          Budgeted
        </div>
        <div style={{ height: 1, background: 'var(--sep)', marginBottom: 12 }} />
        <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--green)' }}>
          <Amount value={budgeted - spent} />
        </div>
        <div className="muted">Savings</div>
      </div>
    </div>
  )
}

// ───────── 6-month trend chart ─────────
function TrendChart({ txs }: { d: AppData; txs: AppData['txs'] }) {
  const months = useMemo(() => {
    const now = new Date()
    return Array.from({ length: 6 }, (_, i) => {
      const dt = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1)
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`
      const t = totals(txs.filter((x) => x.date.startsWith(key)))
      return { label: dt.toLocaleDateString('en-US', { month: 'short' }), inc: t.income + t.deposit, exp: t.expense + t.withdrawal, net: t.balance }
    })
  }, [txs])
  const max = Math.max(1, ...months.flatMap((m) => [m.inc, m.exp]))
  const [hover, setHover] = useState<number | null>(null)
  const sel = months[hover ?? months.length - 1]
  return (
    <div className="card">
      <div className="hstack" style={{ justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div className="muted" style={{ fontSize: 14 }}>
            {sel.label} net
          </div>
          <div style={{ fontSize: 24, fontWeight: 750, color: sel.net >= 0 ? 'var(--green)' : 'var(--red)' }}>
            <Amount value={sel.net} sign />
          </div>
        </div>
        <div className="hstack" style={{ gap: 16, fontSize: 13 }}>
          <span className="hstack" style={{ gap: 6 }}>
            <i style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--green)' }} /> In <b className="amt num">{compact(sel.inc)}</b>
          </span>
          <span className="hstack" style={{ gap: 6 }}>
            <i style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--red)' }} /> Out <b className="amt num">{compact(sel.exp)}</b>
          </span>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 8, height: 170, alignItems: 'end' }} onMouseLeave={() => setHover(null)}>
        {months.map((m, i) => (
          <button
            key={i}
            onMouseEnter={() => setHover(i)}
            onClick={() => setHover(i)}
            style={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', gap: 6, opacity: hover == null || hover === i ? 1 : 0.45, transition: 'opacity .2s' }}
            aria-label={`${m.label}: in ${money(m.inc)}, out ${money(m.exp)}`}
          >
            <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end', height: 140, width: '100%', justifyContent: 'center' }}>
              <motion.i
                initial={{ height: 0 }}
                whileInView={{ height: `${(m.inc / max) * 100}%` }}
                viewport={{ once: true }}
                transition={{ duration: 0.9, delay: i * 0.06, ease: [0.22, 1, 0.36, 1] }}
                style={{ width: '38%', maxWidth: 22, minHeight: 3, borderRadius: 6, background: 'linear-gradient(to top, color-mix(in srgb, var(--green) 55%, transparent), var(--green))' }}
              />
              <motion.i
                initial={{ height: 0 }}
                whileInView={{ height: `${(m.exp / max) * 100}%` }}
                viewport={{ once: true }}
                transition={{ duration: 0.9, delay: i * 0.06 + 0.05, ease: [0.22, 1, 0.36, 1] }}
                style={{ width: '38%', maxWidth: 22, minHeight: 3, borderRadius: 6, background: 'linear-gradient(to top, color-mix(in srgb, var(--red) 55%, transparent), var(--red))' }}
              />
            </div>
            <span className="muted" style={{ fontSize: 12, fontWeight: 600 }}>
              {m.label}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

// ───────── Categories: most spent / most tracked ─────────
function CategoriesCard({ d, txs }: { d: AppData; txs: AppData['txs'] }) {
  const { push } = useUI()
  const [period, setPeriod] = useState<Period>('month')
  const stats = useMemo(() => {
    const range = period === 'all' ? null : periodRange(period === 'week' ? 'weekly' : period === 'month' ? 'monthly' : 'yearly')
    const m = new Map<number, { sum: number; n: number }>()
    let total = 0
    for (const x of txs) {
      if (x.type !== 'expense' || x.categoryId == null) continue
      if (range && !inRange(x.date, range)) continue
      const s = m.get(x.categoryId) ?? { sum: 0, n: 0 }
      s.sum += x.amount
      s.n++
      total += x.amount
      m.set(x.categoryId, s)
    }
    const arr = [...m.entries()].map(([id, s]) => ({ id, ...s, c: d.catMap.get(id) })).filter((x) => x.c)
    return { spent: [...arr].sort((a, b) => b.sum - a.sum), tracked: [...arr].sort((a, b) => b.n - a.n), total }
  }, [txs, period, d.catMap])

  return (
    <>
      <div className="section-title">Categories</div>
      <div className="card">
        <Segmented<Period>
          value={period}
          onChange={setPeriod}
          options={[
            { value: 'week', label: 'Week' },
            { value: 'month', label: 'Month' },
            { value: 'year', label: 'Year' },
            { value: 'all', label: 'All time' },
          ]}
        />
        {stats.spent.length === 0 ? (
          <div className="muted center" style={{ padding: '30px 0 12px' }}>
            No expenses in this period
          </div>
        ) : (
          <>
            <div style={{ marginTop: 18 }}>
              <PieChart
                slices={stats.spent.map((s) => ({ key: s.id, label: s.c!.name, value: s.sum, color: s.c!.color, emoji: s.c!.emoji, onClick: () => push('category', { id: s.id }) }))}
                total={stats.total}
                center={
                  <>
                    <span className="pie-sub">Spent</span>
                    <b>
                      <Amount value={stats.total} animated={false} cur={false} />
                    </b>
                    <span className="pie-sub">{getCurrency()}</span>
                  </>
                }
                money={(v) => <Amount value={v} animated={false} />}
              />
            </div>
            <div className="center" style={{ fontWeight: 650, fontSize: 18, margin: '20px 0 14px' }}>
              The Most Spent
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              {stats.spent.slice(0, 3).map((s) => (
                <button key={s.id} className="vstack" style={{ alignItems: 'center', gap: 6 }} onClick={() => push('category', { id: s.id })}>
                  <Ring value={s.sum / stats.total} size={78} stroke={5} color={s.c!.color}>
                    <span style={{ fontSize: 32 }}>{s.c!.emoji}</span>
                  </Ring>
                  <div style={{ fontWeight: 600, fontSize: 15, textAlign: 'center' }}>{s.c!.name}</div>
                  <div className="muted" style={{ fontSize: 14 }}>
                    <Amount value={s.sum} animated={false} />
                  </div>
                </button>
              ))}
            </div>
            <div className="center" style={{ fontWeight: 650, fontSize: 18, margin: '24px 0 14px' }}>
              The Most Tracked
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              {stats.tracked.slice(0, 3).map((s) => (
                <button key={s.id} className="vstack" style={{ alignItems: 'center', gap: 6 }} onClick={() => push('category', { id: s.id })}>
                  <Ring value={s.n / Math.max(1, stats.tracked[0].n)} size={78} stroke={5} color={s.c!.color}>
                    <span style={{ fontSize: 32 }}>{s.c!.emoji}</span>
                  </Ring>
                  <div style={{ fontWeight: 600, fontSize: 15, textAlign: 'center' }}>{s.c!.name}</div>
                  <div className="muted" style={{ fontSize: 14 }}>
                    {s.n} items
                  </div>
                </button>
              ))}
            </div>
            <div style={{ height: 1, background: 'var(--sep)', margin: '22px 0 8px' }} />
            {stats.spent.slice(0, 8).map((s, i) => (
              <button key={s.id} className="hstack" style={{ width: '100%', padding: '10px 2px', gap: 12 }} onClick={() => push('category', { id: s.id })}>
                <span style={{ fontSize: 22 }}>{s.c!.emoji}</span>
                <div className="grow" style={{ textAlign: 'left' }}>
                  <div className="hstack" style={{ justifyContent: 'space-between', fontSize: 15, marginBottom: 6 }}>
                    <span>{s.c!.name}</span>
                    <span className="muted">
                      <Amount value={s.sum} cur={false} animated={false} /> · {Math.round((s.sum / stats.total) * 100)}%
                    </span>
                  </div>
                  <div className="progress" style={{ height: 6 }}>
                    <motion.i
                      initial={{ width: 0 }}
                      whileInView={{ width: `${(s.sum / stats.spent[0].sum) * 100}%` }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.8, delay: i * 0.05, ease: [0.22, 1, 0.36, 1] }}
                      style={{ '--c': s.c!.color } as React.CSSProperties}
                    />
                  </div>
                </div>
              </button>
            ))}
          </>
        )}
      </div>
    </>
  )
}

// ───────── Subscriptions teaser ─────────
function SubsCard({ subs, onOpen }: { subs: ReturnType<typeof detectSubscriptions>; onOpen: () => void }) {
  const monthly = subs.reduce((s, x) => s + x.yearly / 12, 0)
  const soon = subs.filter((s) => s.dueInHours <= 72)
  return (
    <motion.button whileTap={{ scale: 0.985 }} onClick={onOpen} className="card" style={{ width: '100%', textAlign: 'left' }}>
      {subs.length === 0 ? (
        <div className="hstack" style={{ gap: 14 }}>
          <span style={{ fontSize: 34 }}>🔍</span>
          <div>
            <div style={{ fontWeight: 650 }}>Leak detector is watching</div>
            <div className="muted" style={{ fontSize: 14, marginTop: 2 }}>
              Repeating charges (streaming, gym, apps) will be flagged here automatically.
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="hstack" style={{ justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontSize: 24, fontWeight: 750 }}>
                <Amount value={monthly} />
                <span className="muted" style={{ fontSize: 15, fontWeight: 500 }}>
                  {' '}
                  / month
                </span>
              </div>
              <div className="muted" style={{ fontSize: 14 }}>
                {subs.length} recurring charge{subs.length > 1 ? 's' : ''} · <Amount value={monthly * 12} animated={false} /> a year
              </div>
            </div>
            <span style={{ fontSize: 34 }}>🔁</span>
          </div>
          {soon.length > 0 && (
            <div className="hstack" style={{ marginTop: 14, padding: '10px 12px', borderRadius: 12, background: 'color-mix(in srgb, var(--orange) 14%, transparent)', color: 'var(--orange)', fontWeight: 600, fontSize: 14 }}>
              ⏰ {soon[0].name} renews {soon[0].dueInHours <= 24 ? 'tomorrow' : 'in a few days'}
            </div>
          )}
        </>
      )}
    </motion.button>
  )
}
