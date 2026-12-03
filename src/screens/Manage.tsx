import { AnimatePresence, motion, Reorder } from 'framer-motion'
import { useEffect, useState } from 'react'
import { Icon } from '../components/Icon'
import { TxRow } from '../components/shared'
import { Amount, ColorPick, confirmDialog, EmojiGrid, Empty, Ring, Screen, Segmented, Sheet, Toggle } from '../components/ui'
import { db, setSetting } from '../db'
import { addEvery, budgetPeriodLabel, budgetRange, budgetSpent } from '../lib/finance'
import { BudgetSheet } from './Budgets'
import { CategorySheet } from '../components/CategorySheet'
import { GoalSheet } from '../components/GoalSheet'
import { IconLibrary } from '../components/IconLibrary'
import { dayKey, todayISO, TYPE_META } from '../lib/format'
import { accountBalance, goalSaved, totalBalance } from '../lib/insights'
import { useUI, type AppData } from '../store'
import { TX_TYPES, type Account, type Budget, type Category, type Goal, type Planned } from '../types'

// ───────────────────────── Accounts ─────────────────────────
export function Accounts({ d, add }: { d: AppData; add?: boolean }) {
  const [edit, setEdit] = useState<Partial<Account> | null>(add ? {} : null)
  const { push } = useUI()
  const live = d.accounts.filter((a) => !a.archived)
  const net = totalBalance(d.accounts, d.txs)
  const savings = live.filter((a) => a.kind === 'savings').reduce((s, a) => s + accountBalance(a, d.txs), 0)
  return (
    <Screen
      title="Accounts"
      back
      pushed
      right={
        <motion.button whileTap={{ scale: 0.88 }} className="icon-btn" onClick={() => setEdit({})} aria-label="Add account">
          <Icon name="plus" />
        </motion.button>
      }
    >
      <div className="card glassy mb" style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <div className="muted" style={{ fontSize: 14 }}>
            Net worth
          </div>
          <div style={{ fontSize: 28, fontWeight: 800, color: net < 0 ? 'var(--red)' : 'var(--text)' }}>
            <Amount value={net} />
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="muted" style={{ fontSize: 14 }}>
            In savings
          </div>
          <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--purple)' }}>
            <Amount value={savings} />
          </div>
        </div>
      </div>
      <Reorder.Group
        axis="y"
        values={live}
        onReorder={(arr) => arr.forEach((a, i) => db.accounts.update(a.id!, { order: i }))}
        className="list"
        style={{ listStyle: 'none', margin: 0, padding: 0 }}
      >
        {live.map((a) => (
          <Reorder.Item key={a.id} value={a} className="row-wrap" style={{ position: 'relative', background: 'var(--card)' }}>
            <button className="row" onClick={() => push('account', { id: a.id })}>
              <span className="ico" style={{ '--c': a.color } as React.CSSProperties}>
                {a.emoji}
              </span>
              <div className="main">
                <div className="title">{a.name}</div>
                <div className="sub">
                  {a.kind[0].toUpperCase() + a.kind.slice(1)}
                  {a.mask ? ` · ••${a.mask}` : ''}
                  {a.excludeFromSpendable ? ' · not in safe-to-spend' : ''}
                </div>
              </div>
              <div className="end">
                <Amount value={accountBalance(a, d.txs)} animated={false} className={accountBalance(a, d.txs) < 0 ? 'amt-neg' : ''} />
                <Icon name="chev" className="chev" />
              </div>
            </button>
          </Reorder.Item>
        ))}
      </Reorder.Group>
      <p className="note">Drag to reorder. Add the last 4 digits of a card/account so bank SMS are matched to the right account automatically.</p>
      <AccountSheet edit={edit} onClose={() => setEdit(null)} />
    </Screen>
  )
}

export function AccountDetail({ d, id }: { d: AppData; id: number }) {
  const a = d.accMap.get(id)
  const [edit, setEdit] = useState<Partial<Account> | null>(null)
  if (!a) return <Screen title="Account" back pushed>{null}</Screen>
  const list = d.txs.filter((x) => x.accountId === id || x.toAccountId === id).slice(0, 200)
  return (
    <Screen
      title={`${a.emoji} ${a.name}`}
      back
      pushed
      right={
        <motion.button whileTap={{ scale: 0.88 }} className="icon-btn" onClick={() => setEdit(a)} aria-label="Edit">
          <Icon name="edit" />
        </motion.button>
      }
    >
      <div className="card glassy mb">
        <div className="muted">Current balance</div>
        <div style={{ fontSize: 32, fontWeight: 800 }}>
          <Amount value={accountBalance(a, d.txs)} />
        </div>
      </div>
      {list.length ? (
        <div className="list">
          {list.map((x) => (
            <TxRow key={x.id} x={x} d={d} accountId={id} />
          ))}
        </div>
      ) : (
        <Empty emoji="🫙" title="No transactions in this account" />
      )}
      <AccountSheet edit={edit} onClose={() => setEdit(null)} />
    </Screen>
  )
}

function AccountSheet({ edit, onClose }: { edit: Partial<Account> | null; onClose: () => void }) {
  return (
    <Sheet open={!!edit} onClose={onClose} title={edit?.id ? 'Edit account' : 'New account'} full>
      {edit && <AccountForm key={edit.id ?? 'n'} edit={edit} onClose={onClose} />}
    </Sheet>
  )
}

const KINDS: { v: Account['kind']; label: string; emoji: string }[] = [
  { v: 'cash', label: 'Cash', emoji: '👛' },
  { v: 'bank', label: 'Bank', emoji: '🏦' },
  { v: 'card', label: 'Card', emoji: '💳' },
  { v: 'wallet', label: 'E-wallet', emoji: '📱' },
  { v: 'savings', label: 'Savings', emoji: '🐷' },
]

function AccountForm({ edit, onClose }: { edit: Partial<Account>; onClose: () => void }) {
  const { toast, setAccountId, accountId } = useUI()
  const [a, setA] = useState<Partial<Account>>({ kind: 'bank', emoji: '🏦', color: '#0A84FF', openingBalance: 0, ...edit })
  const [pick, setPick] = useState(false)
  // "Default for new entries" (one account at a time; the first account is used when none is chosen)
  const [isDefault, setIsDefault] = useState(false)
  const [wasDefault, setWasDefault] = useState(false)
  useEffect(() => {
    db.settings.get('defaultAccount').then((s) => {
      const on = a.id != null && s?.value === a.id
      setIsDefault(on)
      setWasDefault(on)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const up = (p: Partial<Account>) => setA((s) => ({ ...s, ...p }))
  const save = async () => {
    if (!a.name?.trim()) return toast('Give the account a name', '✏️')
    const row = { ...a, name: a.name.trim(), openingBalance: Number(a.openingBalance) || 0 } as Account
    let id = a.id
    if (id) await db.accounts.update(id, row as never)
    else id = (await db.accounts.add({ ...row, order: await db.accounts.count(), createdAt: Date.now() })) as number
    if (isDefault) await setSetting('defaultAccount', id)
    else if (wasDefault) await setSetting('defaultAccount', null)
    toast('Account saved', '🏦')
    onClose()
  }
  const archive = async () => {
    const n = await db.transactions.where('accountId').equals(a.id!).count()
    if (n) {
      if (!(await confirmDialog({ title: 'Archive account?', text: `It has ${n} transactions. They stay in your history, the account is just hidden.`, ok: 'Archive' }))) return
      await db.accounts.update(a.id!, { archived: true })
    } else {
      if (!(await confirmDialog({ title: 'Delete account?', ok: 'Delete', danger: true }))) return
      await db.accounts.delete(a.id!)
    }
    if (accountId === a.id) setAccountId('all')
    onClose()
  }
  return (
    <>
      <div className="hstack" style={{ gap: 12, marginBottom: 14 }}>
        <button onClick={() => setPick((p) => !p)} style={{ width: 56, height: 50, fontSize: 30, borderRadius: 14, background: 'var(--card-2)' }}>
          {a.emoji}
        </button>
        <input className="input" placeholder="Name (e.g. Emirates NBD, Cash)" value={a.name ?? ''} onChange={(e) => up({ name: e.target.value })} />
      </div>
      {pick && <EmojiGrid value={a.emoji} onPick={(e) => (up({ emoji: e }), setPick(false))} />}
      <div className="field">
        <label>Type</label>
        <div className="chips">
          {KINDS.map((k) => (
            <button
              key={k.v}
              className={`chip${a.kind === k.v ? ' on' : ''}`}
              onClick={() => up({ kind: k.v, emoji: a.id ? a.emoji : k.emoji, excludeFromSpendable: k.v === 'savings' ? true : a.excludeFromSpendable, inBalance: a.id ? a.inBalance : k.v !== 'card' })}
            >
              {k.emoji} {k.label}
            </button>
          ))}
        </div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label>Opening balance</label>
          <input className="input num" inputMode="decimal" value={a.openingBalance ?? ''} onChange={(e) => up({ openingBalance: e.target.value.replace(/[^0-9.-]/g, '') as never })} />
        </div>
        <div className="field">
          <label>Last 4 digits (for SMS)</label>
          <input className="input num" inputMode="numeric" maxLength={4} placeholder="1234" value={a.mask ?? ''} onChange={(e) => up({ mask: e.target.value.replace(/\D/g, '') })} />
        </div>
      </div>
      <div className="field">
        <label>Color</label>
        <ColorPick value={a.color!} onPick={(c) => up({ color: c })} />
      </div>
      <div className="list mb">
        <div className="row">
          <div className="main">
            <div className="title">Include in Safe-to-Spend</div>
            <div className="sub">Turn off for savings or emergency funds</div>
          </div>
          <Toggle on={!a.excludeFromSpendable} onChange={(v) => up({ excludeFromSpendable: !v })} />
        </div>
        <div className="row">
          <div className="main">
            <div className="title">Default for new entries</div>
            <div className="sub">New expenses and income start on this account (you can change it each time)</div>
          </div>
          <Toggle on={isDefault} onChange={setIsDefault} />
        </div>
        <div className="row">
          <div className="main">
            <div className="title">Count in my total balance</div>
            <div className="sub">{a.kind === 'card' ? 'Off for most credit cards: card spending still counts as spending, but the card money isn\'t yours' : 'Turn off for money that isn\'t yours to spend'}</div>
          </div>
          <Toggle on={a.inBalance !== false} onChange={(v) => up({ inBalance: v })} />
        </div>
      </div>
      <button className="btn primary block" onClick={save}>
        <Icon name="check" /> Save
      </button>
      {a.id && (
        <button className="btn danger block mt" onClick={archive}>
          <Icon name="trash" size={18} /> Archive / delete
        </button>
      )}
    </>
  )
}

// ───────────────────────── Categories ─────────────────────────
export function Categories({ d }: { d: AppData }) {
  const [kind, setKind] = useState<'expense' | 'income'>('expense')
  const [edit, setEdit] = useState<Partial<Category> | null>(null)
  const [editing, setEditing] = useState(false)
  const { push } = useUI()
  const list = d.categories.filter((c) => c.kind === kind && !c.archived)
  const counts = new Map<number, number>()
  for (const x of d.txs) if (x.categoryId != null) counts.set(x.categoryId, (counts.get(x.categoryId) ?? 0) + 1)
  return (
    <Screen
      title="Categories"
      back
      pushed
      right={
        <>
          <button className="pill-btn" style={{ padding: '0 16px' }} onClick={() => setEditing((e) => !e)}>
            {editing ? 'Done' : 'Edit'}
          </button>
          <motion.button whileTap={{ scale: 0.88 }} className="icon-btn" onClick={() => setEdit({ kind })} aria-label="Add category">
            <Icon name="plus" />
          </motion.button>
        </>
      }
    >
      <div className="mb">
        <Segmented
          value={kind}
          onChange={setKind}
          options={[
            { value: 'expense', label: 'Expenses' },
            { value: 'income', label: 'Income' },
          ]}
        />
      </div>
      <Reorder.Group axis="y" values={list} onReorder={(arr) => arr.forEach((c, i) => db.categories.update(c.id!, { order: i }))} className="list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        <AnimatePresence initial={false}>
          {list.map((c) => (
            <Reorder.Item key={c.id} value={c} dragListener={editing} className="row-wrap" style={{ position: 'relative', background: 'var(--card)' }}>
              <button className="row" onClick={() => (editing ? setEdit(c) : push('category', { id: c.id }))}>
                <span className="ico" style={{ '--c': c.color } as React.CSSProperties}>
                  {c.emoji}
                </span>
                <div className="main">
                  <div className="title">{c.name}</div>
                </div>
                <div className="end">
                  {editing ? <Icon name="filter" style={{ color: 'var(--text-3)' }} /> : <>{counts.get(c.id!) ?? 0} items</>}
                </div>
              </button>
            </Reorder.Item>
          ))}
        </AnimatePresence>
      </Reorder.Group>
      <p className="note">{editing ? 'Drag to reorder, tap to rename or change icon.' : 'Tap a category to see its transactions.'}</p>
      <CategorySheet edit={edit} onClose={() => setEdit(null)} />
    </Screen>
  )
}

export function CategoryDetail({ d, id }: { d: AppData; id: number }) {
  const c = d.catMap.get(id)
  const list = d.txs.filter((x) => x.categoryId === id)
  const total = list.reduce((s, x) => s + x.amount, 0)
  const thisMonth = list.filter((x) => x.date.slice(0, 7) === todayISO().slice(0, 7)).reduce((s, x) => s + x.amount, 0)
  const [budgetEdit, setBudgetEdit] = useState<Partial<Budget> | null>(null)
  const budget = d.budgets.find((b) => b.categoryIds.length === 1 && b.categoryIds[0] === id)
  const bSpent = budget ? budgetSpent(budget, d.txs, budgetRange(budget)) : 0
  const bPct = budget?.amount ? bSpent / budget.amount : 0
  return (
    <Screen title={`${c?.emoji ?? ''} ${c?.name ?? 'Category'}`} back pushed>
      {c?.kind === 'expense' &&
        (budget ? (
          <button className="card hstack mb" style={{ width: '100%', textAlign: 'left', gap: 14 }} onClick={() => setBudgetEdit(budget)}>
            <Ring value={bPct} size={56} stroke={6} color={bPct > 1 ? 'var(--red)' : bPct > 0.8 ? 'var(--orange)' : 'var(--green)'}>
              <span style={{ fontSize: 12, fontWeight: 700 }}>{Math.round(bPct * 100)}%</span>
            </Ring>
            <span className="grow">
              <b>
                {budgetPeriodLabel(budget)} budget · <Amount value={budget.amount} animated={false} />
              </b>
              <div className="muted" style={{ fontSize: 14 }}>
                <Amount value={Math.abs(budget.amount - bSpent)} animated={false} /> {bSpent > budget.amount ? 'over' : 'left'}
              </div>
            </span>
            <span style={{ color: 'var(--accent)', fontWeight: 600 }}>Edit</span>
          </button>
        ) : (
          <button className="btn block mb" onClick={() => setBudgetEdit({ categoryIds: [id], period: 'monthly' })}>
            🎯 Set a budget for {c.name}
          </button>
        ))}
      <BudgetSheet d={d} edit={budgetEdit} onClose={() => setBudgetEdit(null)} />
      <div className="grid-2 mb">
        <div className="card">
          <div className="muted" style={{ fontSize: 14 }}>
            This month
          </div>
          <div style={{ fontSize: 22, fontWeight: 750 }}>
            <Amount value={thisMonth} />
          </div>
        </div>
        <div className="card">
          <div className="muted" style={{ fontSize: 14 }}>
            All time · {list.length}
          </div>
          <div style={{ fontSize: 22, fontWeight: 750 }}>
            <Amount value={total} />
          </div>
        </div>
      </div>
      {list.length ? (
        <div className="list">
          {list.slice(0, 300).map((x) => (
            <TxRow key={x.id} x={x} d={d} />
          ))}
        </div>
      ) : (
        <Empty emoji={c?.emoji ?? '🏷️'} title="Nothing here yet" />
      )}
    </Screen>
  )
}

// ───────────────────────── Saving Goals ─────────────────────────
export function Goals({ d }: { d: AppData }) {
  const [edit, setEdit] = useState<Partial<Goal> | null>(null)
  // tap a goal's icon to change it straight away
  const [iconFor, setIconFor] = useState<Goal | null>(null)
  const { openTx, toast } = useUI()
  return (
    <Screen
      title="Saving Goals"
      back
      pushed
      right={
        <motion.button whileTap={{ scale: 0.88 }} className="icon-btn" onClick={() => setEdit({})} aria-label="Add goal">
          <Icon name="plus" />
        </motion.button>
      }
    >
      {d.goals.length === 0 ? (
        <Empty emoji="🏔️" title="Dream it, save it" text="Create a goal (new phone, trip home, emergency fund). Add 'Saving' transactions to fill it." action={<button className="btn primary" onClick={() => setEdit({})}>Create goal</button>} />
      ) : (
        <div className="vstack">
          {d.goals.map((g, i) => {
            const saved = goalSaved(g, d.txs)
            const pct = g.target ? saved / g.target : 0
            const monthsLeft = g.deadline ? Math.max(1, Math.ceil((new Date(g.deadline).getTime() - Date.now()) / (30.4 * 86400000))) : 0
            return (
              <motion.div key={g.id} className="card" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                <div className="hstack" style={{ gap: 16 }}>
                  <button className="goal-icon-btn" onClick={() => setIconFor(g)} aria-label={`Change the icon of ${g.name}`}>
                    <Ring value={pct} size={86} stroke={8} color={g.color}>
                      <span style={{ fontSize: 34 }}>{pct >= 1 ? '🏆' : g.emoji}</span>
                    </Ring>
                    <span className="goal-icon-edit" aria-hidden>
                      <Icon name="edit" size={12} />
                    </span>
                  </button>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 18 }}>{g.name}</div>
                    <div style={{ fontSize: 15, marginTop: 2 }}>
                      <b>
                        <Amount value={saved} />
                      </b>
                      <span className="muted">
                        {' '}
                        of <Amount value={g.target} animated={false} />
                      </span>
                    </div>
                    <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
                      {pct >= 1
                        ? 'Goal reached! 🎉'
                        : g.deadline
                          ? <>Save <Amount value={(g.target - saved) / monthsLeft} animated={false} />/month to finish by {new Date(g.deadline).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}</>
                          : `${Math.round(pct * 100)}% done`}
                    </div>
                  </div>
                </div>
                <div className="grid-2 mt">
                  <button className="btn sm" style={{ background: 'color-mix(in srgb, var(--purple) 18%, transparent)', color: 'var(--purple)' }} onClick={() => openTx({ type: 'saving', goalId: g.id })}>
                    <Icon name="plus" size={18} /> Add money
                  </button>
                  <button className="btn sm" onClick={() => setEdit(g)}>
                    <Icon name="edit" size={16} /> Edit
                  </button>
                </div>
              </motion.div>
            )
          })}
        </div>
      )}
      <GoalSheet edit={edit} onClose={() => setEdit(null)} />
      <Sheet open={!!iconFor} onClose={() => setIconFor(null)} title={iconFor ? `Icon for ${iconFor.name}` : 'Icon'}>
        {iconFor && (
          <IconLibrary
            value={iconFor.emoji}
            color={iconFor.color}
            height={380}
            onPick={async (emoji) => {
              await db.goals.update(iconFor.id!, { emoji })
              setIconFor(null)
              toast('Icon changed', emoji)
            }}
          />
        )}
      </Sheet>
    </Screen>
  )
}

// ───────────────────────── Planned (recurring) ─────────────────────────
export function PlannedScreen({ d }: { d: AppData }) {
  const [edit, setEdit] = useState<Partial<Planned> | null>(null)
  const sorted = [...d.planned].sort((a, b) => a.next.localeCompare(b.next))
  return (
    <Screen
      title="Planned Tracking"
      back
      pushed
      right={
        <motion.button whileTap={{ scale: 0.88 }} className="icon-btn" onClick={() => setEdit({})} aria-label="Add planned">
          <Icon name="plus" />
        </motion.button>
      }
    >
      {sorted.length === 0 ? (
        <Empty emoji="🗓️" title="Plan repeating money" text="Rent, salary, phone bill, school fees… add them once and they're recorded automatically (or you get a reminder)." action={<button className="btn primary" onClick={() => setEdit({})}>Add planned</button>} />
      ) : (
        <div className="list">
          {sorted.map((p) => {
            const c = p.categoryId != null ? d.catMap.get(p.categoryId) : undefined
            const m = TYPE_META[p.type]
            return (
              <button key={p.id} className="row" onClick={() => setEdit(p)} style={{ opacity: p.active ? 1 : 0.5 }}>
                <span className="ico">{c?.emoji ?? m.emoji}</span>
                <div className="main">
                  <div className="title">{p.note || c?.name || m.label}</div>
                  <div className="sub">
                    Every {p.every} · next {new Date(p.next + 'T00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} · {p.auto ? 'auto-add' : 'reminder'}
                  </div>
                </div>
                <div className="end">
                  <Amount value={m.sign * p.amount} animated={false} className={m.sign > 0 ? 'amt-pos' : m.sign < 0 ? 'amt-neg' : ''} cur={false} />
                </div>
              </button>
            )
          })}
        </div>
      )}
      <PlannedSheet d={d} edit={edit} onClose={() => setEdit(null)} />
    </Screen>
  )
}

function PlannedSheet({ d, edit, onClose }: { d: AppData; edit: Partial<Planned> | null; onClose: () => void }) {
  const { toast } = useUI()
  const [p, setP] = useState<Partial<Planned>>({})
  const [key, setKey] = useState<unknown>(null)
  if (edit !== key) {
    setKey(edit)
    setP({ type: 'expense', every: 'month', auto: true, active: true, next: dayKey(todayISO()), accountId: d.accounts[0]?.id, ...edit })
  }
  const kind = p.type === 'income' || p.type === 'deposit' ? 'income' : 'expense'
  const save = async () => {
    const amount = Number(p.amount)
    if (!amount) return toast('Enter an amount', '✏️')
    const row = { ...p, amount } as Planned
    if (p.id) await db.planned.update(p.id, row as never)
    else await db.planned.add(row)
    toast('Planned saved', '🗓️')
    onClose()
  }
  const remove = async () => {
    if (!(await confirmDialog({ title: 'Delete planned item?', ok: 'Delete', danger: true }))) return
    await db.planned.delete(p.id!)
    onClose()
  }
  return (
    <Sheet open={!!edit} onClose={onClose} title={p.id ? 'Edit planned' : 'New planned'} full>
      <div className="chips mb">
        {TX_TYPES.filter((t) => t !== 'transfer').map((t) => (
          <button key={t} className={`chip${p.type === t ? ' on' : ''}`} style={{ '--c': TYPE_META[t].color } as React.CSSProperties} onClick={() => setP({ ...p, type: t, categoryId: undefined })}>
            {TYPE_META[t].emoji} {TYPE_META[t].label}
          </button>
        ))}
      </div>
      <div className="grid-2">
        <div className="field">
          <label>Amount</label>
          <input className="input num" inputMode="decimal" value={p.amount ?? ''} onChange={(e) => setP({ ...p, amount: e.target.value.replace(/[^0-9.]/g, '') as never })} />
        </div>
        <div className="field">
          <label>Name</label>
          <input className="input" placeholder="Rent, Salary, Netflix…" value={p.note ?? ''} onChange={(e) => setP({ ...p, note: e.target.value })} />
        </div>
        <div className="field">
          <label>Next date</label>
          <input className="input" type="date" value={p.next} onChange={(e) => setP({ ...p, next: e.target.value })} />
        </div>
        <div className="field">
          <label>Repeats</label>
          <select className="input" value={p.every} onChange={(e) => setP({ ...p, every: e.target.value as Planned['every'] })}>
            <option value="day">Every day</option>
            <option value="week">Every week</option>
            <option value="month">Every month</option>
            <option value="year">Every year</option>
          </select>
        </div>
      </div>
      <div className="field">
        <label>Category</label>
        <div className="chips">
          {d.categories
            .filter((c) => c.kind === kind && !c.archived)
            .map((c) => (
              <button key={c.id} className={`chip${p.categoryId === c.id ? ' on' : ''}`} style={{ '--c': c.color } as React.CSSProperties} onClick={() => setP({ ...p, categoryId: c.id })}>
                {c.emoji} {c.name}
              </button>
            ))}
        </div>
      </div>
      <div className="field">
        <label>Account</label>
        <div className="chips">
          {d.accounts
            .filter((a) => !a.archived)
            .map((a) => (
              <button key={a.id} className={`chip${p.accountId === a.id ? ' on' : ''}`} onClick={() => setP({ ...p, accountId: a.id })}>
                {a.emoji} {a.name}
              </button>
            ))}
        </div>
      </div>
      <div className="list mb">
        <div className="row">
          <div className="main">
            <div className="title">Add automatically</div>
            <div className="sub">Off = only remind me</div>
          </div>
          <Toggle on={!!p.auto} onChange={(auto) => setP({ ...p, auto })} />
        </div>
        <div className="row">
          <div className="main">
            <div className="title">Active</div>
          </div>
          <Toggle on={!!p.active} onChange={(active) => setP({ ...p, active })} />
        </div>
      </div>
      <button className="btn primary block" onClick={save}>
        <Icon name="check" /> Save
      </button>
      {p.id && (
        <>
          <button
            className="btn block mt"
            onClick={async () => {
              await db.transactions.add({ type: p.type!, amount: Number(p.amount), date: `${p.next}T09:00`, categoryId: p.categoryId, accountId: p.accountId!, note: p.note, source: 'planned', createdAt: Date.now() })
              await db.planned.update(p.id!, { next: addEvery(p.next!, p.every!) })
              toast('Recorded now', '✅')
              onClose()
            }}
          >
            Record this one now
          </button>
          <button className="btn danger block mt" onClick={remove}>
            <Icon name="trash" size={18} /> Delete
          </button>
        </>
      )}
    </Sheet>
  )
}
