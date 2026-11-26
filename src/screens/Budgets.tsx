import { AnimatePresence, motion } from 'framer-motion'
import { useState, useMemo } from 'react'
import { Icon } from '../components/Icon'
import { AccountPill } from '../components/shared'
import { Amount, COLORS, confirmDialog, Empty, Ring, Screen, Segmented, Sheet, spring } from '../components/ui'
import { PieChart } from '../components/PieChart'
import { CategorySheet } from '../components/CategorySheet'
import { db } from '../db'
import { budgetPeriodLabel, budgetRange, budgetSpent, previousRange, recommendedDaily } from '../lib/finance'
import { compact, monthLabel } from '../lib/format'
import { useUI, type AppData } from '../store'
import { ScreenWidgets } from './Widgets'
import type { Budget, Category } from '../types'

export function Budgets({ d }: { d: AppData }) {
  const [edit, setEdit] = useState<Partial<Budget> | null>(null)
  const items = d.budgets.map((b) => {
    const r = budgetRange(b)
    const spent = budgetSpent(b, d.txs, r)
    return { b, r, spent, left: b.amount - spent, pct: b.amount ? spent / b.amount : 0, rec: recommendedDaily(b.amount - spent, r) }
  })
  const total = items.reduce((s, x) => s + x.b.amount, 0)
  const spentAll = items.reduce((s, x) => s + x.spent, 0)

  return (
    <Screen title="Budgets" left={<AccountPill d={d} />}>
      <div style={{ margin: '0 6px 14px' }}>
        <div style={{ fontSize: 22, fontWeight: 700 }}>Current Month</div>
        <div className="muted">{monthLabel(new Date())}</div>
      </div>
      <ScreenWidgets d={d} place="budgets" />

      {items.length === 0 ? (
        <Empty
          emoji="🎯"
          title="No budgets yet"
          text="Set a limit for a category like Food, for all spending, or for a one-off project like a trip. We'll tell you how much you can spend each day."
          action={
            <button className="btn primary" onClick={() => setEdit({})}>
              <Icon name="plus" /> Create budget
            </button>
          }
        />
      ) : (
        <>
          <div className="list">
            <AnimatePresence initial={false}>
              {items.map(({ b, left, pct, rec }, i) => {
                const color = pct > 1 ? 'var(--red)' : pct > 0.8 ? 'var(--orange)' : 'var(--green)'
                return (
                  <motion.button
                    layout
                    key={b.id}
                    className="row"
                    style={{ padding: '16px 18px', gap: 18 }}
                    onClick={() => setEdit(b)}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ delay: i * 0.04 }}
                  >
                    <Ring value={pct} size={74} stroke={8} color={color}>
                      <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-2)' }}>{Math.round(pct * 100)}%</span>
                    </Ring>
                    <div className="main">
                      <div className="title" style={{ fontWeight: 650, fontSize: 19 }}>
                        {b.emoji} {b.name}
                      </div>
                      <div style={{ color: left < 0 ? 'var(--red)' : 'var(--green)', fontWeight: 650, fontSize: 17, marginTop: 2 }}>
                        <Amount value={Math.abs(left)} /> {left < 0 ? 'Over' : 'Left'}
                      </div>
                      <div className="sub">
                        {budgetPeriodLabel(b)} · <Amount value={rec} animated={false} />/day ·{' '}
                        {b.categoryIds.length ? b.categoryIds.map((id) => d.catMap.get(id)?.emoji).join('') : 'All spending'}
                      </div>
                    </div>
                  </motion.button>
                )
              })}
            </AnimatePresence>
          </div>
          {/* small pie: what each budget has used, and what's left */}
          <motion.div className="card budget-pie" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>
            <PieChart
              size={124}
              max={5}
              total={Math.max(total, spentAll)}
              slices={[
                ...items.map(({ b, spent }, i) => ({ key: b.id!, label: b.name, value: spent, color: COLORS[i % COLORS.length], emoji: b.emoji, onClick: () => setEdit(b) })),
                ...(total > spentAll ? [{ key: '__left', label: 'Left', value: total - spentAll, color: 'rgba(142,142,147,0.35)', emoji: '✨' }] : []),
              ]}
              center={
                <>
                  <span className="pie-sub">{Math.round((total ? spentAll / total : 0) * 100)}% used</span>
                  <b>
                    <Amount value={spentAll} animated={false} cur={false} />
                  </b>
                  <span className="pie-sub">
                    of <Amount value={total} animated={false} cur={false} />
                  </span>
                </>
              }
              money={(v) => <Amount value={v} animated={false} />}
            />
          </motion.div>
        </>
      )}

      <motion.button
        className="fab"
        style={{ background: 'var(--blue)', color: '#fff', boxShadow: '0 10px 30px color-mix(in srgb, var(--blue) 45%, transparent)' }}
        onClick={() => setEdit({})}
        whileTap={{ scale: 0.88 }}
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={spring}
        aria-label="New budget"
      >
        <Icon name="plus" stroke={2.6} />
      </motion.button>

      <BudgetSheet d={d} edit={edit} onClose={() => setEdit(null)} />
    </Screen>
  )
}

export function BudgetSheet({ d, edit, onClose }: { d: AppData; edit: Partial<Budget> | null; onClose: () => void }) {
  return (
    <Sheet
      open={!!edit}
      onClose={onClose}
      full
      title={edit?.id ? 'Edit budget' : 'Create budget'}
      right={
        <motion.button whileTap={{ scale: 0.94 }} type="submit" form="budget-form" className="sheet-cta">
          {edit?.id ? 'Save' : 'Create'}
        </motion.button>
      }
    >
      {edit && <BudgetForm key={edit.id ?? 'new' + (edit.categoryIds?.join(',') ?? '')} d={d} edit={edit} onClose={onClose} />}
    </Sheet>
  )
}

const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
const SPANS: { v: Budget['period']; l: string }[] = [
  { v: 'daily', l: 'Daily' },
  { v: 'weekly', l: 'Weekly' },
  { v: 'monthly', l: 'Monthly' },
  { v: 'yearly', l: 'Yearly' },
]

// name ideas → the categories they usually cover
const NAME_IDEAS: Record<'recurring' | 'project', { name: string; emoji: string; cats: string[] }[]> = {
  recurring: [
    { name: 'Monthly food', emoji: '🍽️', cats: ['Food', 'Eating Out', 'Groceries', 'Snacks'] },
    { name: 'Groceries', emoji: '🛒', cats: ['Groceries', 'Fruits', 'Vegetables'] },
    { name: 'Bills', emoji: '🧾', cats: ['Bills', 'Electricity', 'Mobile', 'Telephone'] },
    { name: 'Getting around', emoji: '🚗', cats: ['Transportation', 'Gasoline', 'Car'] },
    { name: 'Shopping', emoji: '🛍️', cats: ['Shopping', 'Clothing', 'Beauty'] },
    { name: 'Fun money', emoji: '🎉', cats: ['Entertainment', 'Social', 'Eating Out'] },
  ],
  project: [
    { name: 'Trip', emoji: '✈️', cats: ['Travel', 'Eating Out', 'Transportation', 'Shopping'] },
    { name: 'Wedding', emoji: '💍', cats: ['Gift', 'Clothing', 'Beauty', 'Eating Out'] },
    { name: 'Ramadan', emoji: '🌙', cats: ['Groceries', 'Food', 'Gift', 'Family'] },
    { name: 'Home move', emoji: '📦', cats: ['Furniture', 'Home', 'Transportation'] },
    { name: 'Birthday', emoji: '🎂', cats: ['Gift', 'Eating Out', 'Entertainment'] },
    { name: 'New baby', emoji: '👶', cats: ['Baby', 'Health', 'Shopping'] },
  ],
}
const POPULAR = ['Groceries', 'Eating Out', 'Transportation', 'Shopping', 'Bills', 'Rent', 'Gasoline', 'Entertainment']
/** a friendly round number: 1,234 → 1,250 · 87 → 90 */
const nice = (v: number) => {
  if (v <= 0) return 0
  const step = v < 100 ? 5 : v < 1000 ? 10 : v < 10000 ? 50 : 500
  return Math.ceil(v / step) * step
}

/** Name · value · recurring or project · time span · categories included */
function BudgetForm({ d, edit, onClose }: { d: AppData; edit: Partial<Budget>; onClose: () => void }) {
  const { toast } = useUI()
  const [name, setName] = useState(edit.name ?? '')
  const [amount, setAmount] = useState(edit.amount ? String(edit.amount) : '')
  const [timing, setTiming] = useState<'recurring' | 'project'>(edit.timing ?? 'recurring')
  const [period, setPeriod] = useState<Budget['period']>(edit.period ?? 'monthly')
  const today = new Date()
  const in30 = new Date(today)
  in30.setDate(in30.getDate() + 30)
  const [start, setStart] = useState(edit.start ?? iso(today))
  const [end, setEnd] = useState(edit.end ?? iso(in30))
  const [cats, setCats] = useState<number[]>(edit.categoryIds ?? [])
  const [picking, setPicking] = useState(false)
  const [newCat, setNewCat] = useState<Partial<Category> | null>(null)
  const chosen = cats.map((id) => d.catMap.get(id)).filter(Boolean) as Category[]
  const all = d.categories.filter((c) => c.kind === 'expense' && !c.archived).sort((a, b) => a.name.localeCompare(b.name))

  // ── suggestions from my own spending (last 90 days) ──
  const spend = useMemo(() => {
    const since = Date.now() - 90 * 864e5
    const m = new Map<number, number>()
    let total = 0
    let count = 0
    for (const x of d.txs) {
      if (x.type !== 'expense' || new Date(x.date).getTime() < since) continue
      total += x.amount
      count++
      if (x.categoryId != null) m.set(x.categoryId, (m.get(x.categoryId) ?? 0) + x.amount)
    }
    return { m, total, count }
  }, [d.txs])
  const suggestCats = useMemo(() => {
    const top = [...spend.m.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => d.catMap.get(id)).filter((c): c is Category => !!c && !c.archived && c.kind === 'expense')
    const pop = POPULAR.map((n) => all.find((c) => c.name === n)).filter((c): c is Category => !!c)
    const out: Category[] = []
    for (const c of [...top, ...pop]) if (!cats.includes(c.id!) && !out.some((o) => o.id === c.id)) out.push(c)
    return out.slice(0, 6)
  }, [spend, cats, all, d.catMap])
  // what these categories usually cost per period (from the last 90 days)
  const amountIdeas = useMemo(() => {
    const in90 = cats.length ? cats.reduce((s, id) => s + (spend.m.get(id) ?? 0), 0) : spend.total
    // only once there is enough history to say something useful
    if (!in90 || spend.count < 8) return []
    const perDay = in90 / 90
    const days = timing === 'project' ? Math.max(1, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 864e5) + 1) : { daily: 1, weekly: 7, monthly: 30.4, yearly: 365 }[period]
    const usual = perDay * days
    return [
      { label: 'Usual', v: nice(usual) },
      { label: 'Save 10%', v: nice(usual * 0.9) },
      { label: 'Save 20%', v: nice(usual * 0.8) },
    ].filter((x, i, a) => x.v > 0 && a.findIndex((y) => y.v === x.v) === i)
  }, [cats, spend, timing, period, start, end])
  const applyIdea = (idea: { name: string; cats: string[] }) => {
    setName(idea.name)
    const ids = idea.cats.map((n) => all.find((c) => c.name === n)?.id).filter((x): x is number => x != null)
    if (ids.length) setCats((s) => [...new Set([...s, ...ids])])
  }

  const save = async (e?: React.FormEvent) => {
    e?.preventDefault()
    const a = parseFloat(amount)
    if (!a) return toast('Enter the budget value', '✏️')
    if (timing === 'project' && (!start || !end || end < start)) return toast('Choose a start and end date', '📅')
    const b: Budget = {
      name: name.trim() || (chosen.length === 1 ? chosen[0].name : chosen.length ? chosen.map((c) => c.name).slice(0, 2).join(' & ') : 'All spending'),
      emoji: chosen[0]?.emoji ?? '🎯',
      amount: a,
      period,
      timing,
      start: timing === 'project' ? start : undefined,
      end: timing === 'project' ? end : undefined,
      categoryIds: cats,
      createdAt: edit.createdAt ?? Date.now(),
    }
    if (edit.id) await db.budgets.update(edit.id, b as never)
    else await db.budgets.add(b)
    toast(edit.id ? 'Budget updated' : 'Budget created', b.emoji)
    onClose()
  }
  const remove = async () => {
    if (!(await confirmDialog({ title: 'Delete budget?', ok: 'Delete', danger: true }))) return
    await db.budgets.delete(edit.id!)
    onClose()
  }

  // history of the last 6 periods (recurring budgets)
  const hist: { label: string; spent: number }[] = []
  if (edit.id && (edit.timing ?? 'recurring') === 'recurring') {
    let ref = new Date()
    const b = edit as Budget
    hist.push({ label: 'Now', spent: budgetSpent(b, d.txs, budgetRange(b)) })
    for (let i = 0; i < 5; i++) {
      const r = previousRange(b.period, ref)
      hist.unshift({ label: r[0].toLocaleDateString('en-US', b.period === 'yearly' ? { year: 'numeric' } : b.period === 'monthly' ? { month: 'short' } : { month: 'short', day: 'numeric' }), spent: budgetSpent(b, d.txs, r) })
      ref = r[0]
    }
  }
  const histMax = Math.max(edit.amount ?? 1, ...hist.map((h) => h.spent))

  return (
    <form id="budget-form" onSubmit={save} className="bform">
      <div className="bform-field">
        <label>Budget name</label>
        <input className="input" placeholder={chosen.length === 1 ? chosen[0].name : 'e.g. Monthly food, Wedding, Trip'} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        {!name.trim() && (
          <div className="sugg">
            {NAME_IDEAS[timing].map((x) => (
              <motion.button key={x.name} type="button" whileTap={{ scale: 0.92 }} className="sugg-chip" onClick={() => applyIdea(x)}>
                {x.emoji} {x.name}
              </motion.button>
            ))}
          </div>
        )}
      </div>

      <div className="bform-field">
        <label>Budget value</label>
        <div className="bform-money">
          <input className="input num" inputMode="decimal" placeholder="Enter amount" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} />
          <span>{d.settings.currency as string}</span>
        </div>
        {amountIdeas.length > 0 && (
          <div className="sugg">
            {amountIdeas.map((x) => (
              <motion.button key={x.label} type="button" whileTap={{ scale: 0.92 }} className={`sugg-chip${Number(amount) === x.v ? ' on' : ''}`} onClick={() => setAmount(String(x.v))}>
                <span className="sugg-k">{x.label}</span> {x.v.toLocaleString()}
              </motion.button>
            ))}
          </div>
        )}
      </div>

      <div className="bform-field">
        <label>Budget timing</label>
        <div className="bform-box">
          <Segmented
            value={timing}
            onChange={setTiming}
            options={[
              { value: 'recurring', label: 'Recurring' },
              { value: 'project', label: 'Project' },
            ]}
          />
          <p className="bform-hint">{timing === 'recurring' ? 'Starts again every period, e.g. every month.' : 'One-off budget between two dates: a trip, a wedding, Ramadan, a home move…'}</p>
        </div>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {timing === 'recurring' ? (
          <motion.div key="rec" className="bform-field" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.16 }}>
            <label>Budget time span</label>
            <div className="bform-select">
              <select value={period} onChange={(e) => setPeriod(e.target.value as Budget['period'])}>
                {SPANS.map((s) => (
                  <option key={s.v} value={s.v}>
                    {s.l}
                  </option>
                ))}
              </select>
              <Icon name="down" size={18} />
            </div>
          </motion.div>
        ) : (
          <motion.div key="proj" className="bform-field" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.16 }}>
            <label>Project dates</label>
            <div className="grid-2">
              <input className="input" type="date" value={start} onChange={(e) => setStart(e.target.value)} aria-label="Start date" />
              <input className="input" type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} aria-label="End date" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="bform-field">
        <label>Categories included</label>
        <div className="bform-box bform-cats">
          <AnimatePresence initial={false}>
            {chosen.map((c) => (
              <motion.span key={c.id} layout className="bform-cat" style={{ '--c': c.color } as React.CSSProperties} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }}>
                {c.emoji} {c.name}
                <button type="button" aria-label={`Remove ${c.name}`} onClick={() => setCats((s) => s.filter((x) => x !== c.id))}>
                  <Icon name="close" size={14} />
                </button>
              </motion.span>
            ))}
          </AnimatePresence>
          <button type="button" className="bform-add" onClick={() => setPicking(true)}>
            <Icon name="plus" size={20} stroke={2.4} /> Add category
          </button>
          {suggestCats.length > 0 && (
            <div className="bform-sugg">
              <span className="sugg-label">✨ Suggested{spend.m.size ? ' · where your money goes' : ''}</span>
              <div className="sugg">
                <AnimatePresence initial={false}>
                  {suggestCats.map((c) => (
                    <motion.button
                      key={c.id}
                      layout
                      type="button"
                      className="sugg-chip"
                      style={{ '--c': c.color } as React.CSSProperties}
                      initial={{ opacity: 0, scale: 0.85 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.85 }}
                      whileTap={{ scale: 0.9 }}
                      onClick={() => setCats((s) => [...s, c.id!])}
                    >
                      <Icon name="plus" size={13} stroke={2.6} /> {c.emoji} {c.name}
                    </motion.button>
                  ))}
                </AnimatePresence>
              </div>
            </div>
          )}
          {!chosen.length && <p className="bform-hint" style={{ width: '100%' }}>No categories = every expense counts.</p>}
        </div>
      </div>

      {hist.length > 0 && (
        <div className="card" style={{ background: 'var(--card-2)', marginBottom: 14 }}>
          <div className="muted" style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>
            HISTORY
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6,1fr)', gap: 6, height: 110, alignItems: 'end' }}>
            {hist.map((h, i) => (
              <div key={i} className="vstack" style={{ alignItems: 'center', gap: 4, height: '100%', justifyContent: 'flex-end' }}>
                <span className="muted num amt" style={{ fontSize: 10 }}>
                  {compact(h.spent)}
                </span>
                <motion.i initial={{ height: 0 }} animate={{ height: `${(h.spent / histMax) * 70}%` }} transition={{ delay: i * 0.05, duration: 0.6 }} style={{ width: 18, minHeight: 3, borderRadius: 5, background: h.spent > (edit.amount ?? 0) ? 'var(--red)' : 'var(--green)' }} />
                <span className="muted" style={{ fontSize: 11 }}>
                  {h.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {edit.id && (
        <button type="button" className="btn danger block" onClick={remove}>
          <Icon name="trash" size={18} /> Delete budget
        </button>
      )}

      {/* category chooser (multi) with "create new" */}
      <Sheet open={picking} onClose={() => setPicking(false)} title="Add categories" right={<button type="button" className="sheet-cta" onClick={() => setPicking(false)}>Done</button>}>
        <div className="bpick">
          {all.map((c) => {
            const on = cats.includes(c.id!)
            return (
              <motion.button type="button" key={c.id} whileTap={{ scale: 0.92 }} className={`catpick-item${on ? ' on' : ''}`} style={{ '--c': c.color } as React.CSSProperties} onClick={() => setCats((s) => (on ? s.filter((x) => x !== c.id) : [...s, c.id!]))}>
                <span className="catpick-circle" style={{ width: 58, height: 58 }}>
                  <span className="catpick-emoji" style={{ fontSize: 28 }}>{c.emoji}</span>
                  {on && (
                    <span className="bpick-check">
                      <Icon name="check" size={13} stroke={3.2} />
                    </span>
                  )}
                </span>
                <span className="catpick-label">{c.name}</span>
              </motion.button>
            )
          })}
          <motion.button type="button" whileTap={{ scale: 0.92 }} className="catpick-item" onClick={() => setNewCat({ kind: 'expense' })}>
            <span className="catpick-circle add" style={{ width: 58, height: 58 }}>
              <Icon name="plus" size={26} stroke={2.2} />
            </span>
            <span className="catpick-label">New</span>
          </motion.button>
        </div>
      </Sheet>
      <CategorySheet edit={newCat} onClose={() => setNewCat(null)} onCreated={(id) => setCats((s) => [...s, id])} />
    </form>
  )
}
