import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AttachField } from '../components/AttachField'
import { Icon } from '../components/Icon'
import { Amount, confirmDialog, Empty, Screen, Sheet, Toggle } from '../components/ui'
import { db, setSetting } from '../db'
import { BILL_KINDS, cardOwed, cardsToPay, daysUntil, loanLeft, loansLeft, dueLabel, dueTone, emojiOf, kindOfBill, markPaid, monthlyCost, nameOf, nextDue, REMIND_CHOICES, defaultRemind, skipOnce, TEMPLATES, upcoming, type BillTemplate } from '../lib/bills'
import { dayKey, todayISO } from '../lib/format'
import { detectSubscriptions } from '../lib/insights'
import { useUI, type AppData } from '../store'
import type { BillKind, Planned } from '../types'

/** open the "new bill" sheet from anywhere (Tracking strip, Overview, More…) */
export const openNewBill = (template?: string) => window.dispatchEvent(new CustomEvent('mony-new-bill', { detail: template }))
/** open one bill (Coming up cards, widgets) */
export const openBill = (id: number) => window.dispatchEvent(new CustomEvent('mony-open-bill', { detail: id }))

// ───────── the hub: More → Bills & subscriptions ─────────
export function BillsScreen({ d }: { d: AppData }) {
  const { toast } = useUI()
  const [edit, setEdit] = useState<Partial<Planned> | null>(null)
  const [filter, setFilter] = useState<BillKind | 'all'>('all')
  const all = useMemo(() => upcoming(d.planned, 9999), [d.planned])
  const shown = all.filter((x) => filter === 'all' || kindOfBill(x.p) === filter)
  const paused = d.planned.filter((p) => !p.active)
  const perMonth = monthlyCost(d.planned)
  const cards = useMemo(() => cardsToPay(d.accounts, d.txs), [d.accounts, d.txs])
  const loans = loansLeft(d.planned)
  const subsMonth = monthlyCost(d.planned, 'subscription')
  const soon = all.filter((x) => x.days <= 7)
  const kinds = BILL_KINDS.filter((k) => d.planned.some((p) => kindOfBill(p) === k.kind))

  // repeating charges found in spending that aren't tracked yet
  const found = useMemo(
    () =>
      detectSubscriptions(d.txs).filter(
        (s) => !d.planned.some((p) => Math.abs(p.amount - s.amount) < Math.max(1, s.amount * 0.1) && (p.note ?? '').toLowerCase() === s.name.toLowerCase()),
      ),
    [d.txs, d.planned],
  )

  const groups: { title: string; items: typeof shown }[] = [
    { title: 'Overdue', items: shown.filter((x) => x.days < 0) },
    { title: 'This week', items: shown.filter((x) => x.days >= 0 && x.days <= 7) },
    { title: 'This month', items: shown.filter((x) => x.days > 7 && x.days <= 31) },
    { title: 'Later', items: shown.filter((x) => x.days > 31) },
  ].filter((g) => g.items.length)

  return (
    <Screen
      title="Bills & subscriptions"
      back
      pushed
      right={
        <motion.button whileTap={{ scale: 0.88 }} className="icon-btn" onClick={() => setEdit({})} aria-label="Add bill">
          <Icon name="plus" />
        </motion.button>
      }
    >
      {d.planned.length === 0 ? (
        <>
          <Empty
            emoji="🧾"
            title="Never miss a payment"
            text="Add your subscriptions, rent, credit card due dates and bills once. Money Note reminds you before each one — and shows what they cost every month."
          />
          <TemplateGrid onPick={(t) => setEdit(fromTemplate(t, d))} />
        </>
      ) : (
        <>
          {/* summary */}
          <motion.div className="card glassy bills-hero" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            <div>
              <div className="muted">Repeating costs</div>
              <div className="bills-big">
                <Amount value={perMonth} /> <small>/ month</small>
              </div>
              <div className="muted" style={{ fontSize: 13 }}>
                {subsMonth > 0 && (
                  <>
                    Subscriptions <Amount value={subsMonth} animated={false} />/mo ·{' '}
                  </>
                )}
                <Amount value={perMonth * 12} animated={false} /> a year
              </div>
            </div>
            <div className="bills-soon">
              <b>{soon.length}</b>
              <span>due this week</span>
            </div>
          </motion.div>

          {(cards.total > 0 || loans > 0) && (
            <div className="bills-owe">
              {cards.total > 0 && (
                <div className="bills-owe-box">
                  <span>💳 Credit cards to pay</span>
                  <b>
                    <Amount value={cards.total} animated={false} />
                  </b>
                  {cards.list
                    .filter((x) => x.owed > 0)
                    .map((x) => (
                      <small key={x.account.id}>
                        {x.account.name}: <Amount value={x.owed} animated={false} />
                      </small>
                    ))}
                </div>
              )}
              {loans > 0 && (
                <div className="bills-owe-box loan">
                  <span>🏦 Loans left to repay</span>
                  <b>
                    <Amount value={loans} animated={false} />
                  </b>
                  <small>{d.planned.filter((p) => p.active && kindOfBill(p) === 'loan' && p.total).length} loan(s)</small>
                </div>
              )}
            </div>
          )}

          {kinds.length > 1 && (
            <div className="chips mb" style={{ flexWrap: 'nowrap', overflowX: 'auto' }}>
              <button className={`chip${filter === 'all' ? ' on' : ''}`} onClick={() => setFilter('all')}>
                All
              </button>
              {kinds.map((k) => (
                <button key={k.kind} className={`chip${filter === k.kind ? ' on' : ''}`} onClick={() => setFilter(k.kind)}>
                  {k.emoji} {k.label}
                </button>
              ))}
            </div>
          )}

          {groups.map((g) => (
            <div key={g.title}>
              <div className="section-title sm">{g.title}</div>
              <div className="list">
                {g.items.map((x) => (
                  <BillRow key={x.p.id} d={d} p={x.p} days={x.days} onOpen={() => setEdit(x.p)} />
                ))}
              </div>
            </div>
          ))}
          {paused.length > 0 && filter === 'all' && (
            <>
              <div className="section-title sm">Paused</div>
              <div className="list">
                {paused.map((p) => (
                  <BillRow key={p.id} d={d} p={p} days={daysUntil(p.next)} onOpen={() => setEdit(p)} />
                ))}
              </div>
            </>
          )}
          <button className="btn primary block mt" onClick={() => setEdit({})}>
            <Icon name="plus" /> Add a bill, subscription or card
          </button>
        </>
      )}

      {found.length > 0 && (
        <>
          <div className="section-title sm">🕵️ Spotted in your spending</div>
          <div className="list">
            {found.map((s) => {
              const c = s.categoryId != null ? d.catMap.get(s.categoryId) : undefined
              return (
                <div key={s.key} className="row">
                  <span className="ico">{c?.emoji ?? '🔁'}</span>
                  <div className="main">
                    <div className="title">{s.name}</div>
                    <div className="sub">
                      Every {s.every} · paid {s.count}× · <Amount value={s.yearly} animated={false} />
                      /year
                    </div>
                  </div>
                  <button
                    className="btn primary sm"
                    onClick={async () => {
                      await db.planned.add({ type: 'expense', kind: 'subscription', amount: s.amount, categoryId: s.categoryId, accountId: s.accountId, note: s.name, every: s.every, next: s.next, auto: true, active: true, remind: defaultRemind('subscription') })
                      toast(`Tracking ${s.name} — you'll be reminded before it renews`, '🔔')
                    }}
                  >
                    Track
                  </button>
                </div>
              )
            })}
          </div>
          <p className="note">Repeating charges Money Note noticed. Track them to get a reminder before each one — and cancel the ones you don't use.</p>
        </>
      )}

      <BillSheet d={d} edit={edit} onClose={() => setEdit(null)} />
    </Screen>
  )
}

function BillRow({ d, p, days, onOpen }: { d: AppData; p: Planned; days: number; onOpen: () => void }) {
  const { toast } = useUI()
  const income = p.type === 'income' || p.type === 'deposit'
  const card = kindOfBill(p) === 'card' && p.cardId != null ? d.accounts.find((a) => a.id === p.cardId) : undefined
  const owed = card ? cardOwed(card, d.txs) : 0
  const loan = loanLeft(p)
  const tone = dueTone(days)
  const paid = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (p.varies) return onOpen()
    await markPaid(p)
    const n = nextDue(p)
    toast(income ? `${nameOf(p, d.catMap)} received` : `${nameOf(p, d.catMap)} paid ✓ — next one ${dueLabel(daysUntil(n), n).toLowerCase()}`, '✅')
  }
  return (
    <motion.div layout className="row bill-row" role="button" onClick={onOpen} style={{ opacity: p.active ? 1 : 0.5 }}>
      <span className="ico">{emojiOf(p, d.catMap)}</span>
      <div className="main">
        <div className="title">
          {nameOf(p, d.catMap)} {p.trial && <span className="tag">trial</span>}
        </div>
        <div className={`sub due-${tone}`}>
          {p.active ? dueLabel(days, p.next) : loan && loan.left === 0 ? 'Fully repaid 🎉' : 'Paused'} · every {p.every}
          {p.auto ? ' · auto' : ''}
          {p.photo ? ' · 📎' : ''}
        </div>
        {loan && (
          <div className="loan-bar">
            <i style={{ width: `${Math.round(loan.pct * 100)}%` }} />
            <span>
              <Amount value={loan.left} animated={false} /> left · {loan.payments} payment{loan.payments === 1 ? '' : 's'}
            </span>
          </div>
        )}
      </div>
      <div className="end" style={{ flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
        {card && owed > 0 ? <Amount value={-owed} animated={false} className="amt-neg" /> : p.varies ? <span className="muted" style={{ fontSize: 13 }}>varies</span> : <Amount value={income ? p.amount : -p.amount} animated={false} className={income ? 'amt-pos' : 'amt-neg'} />}
        {p.active && (
          <button className="tag tag-paid" onClick={paid}>
            {income ? 'Received ✓' : days <= 0 ? 'Pay now ✓' : 'Pay now'}
          </button>
        )}
      </div>
    </motion.div>
  )
}
function TemplateGrid({ onPick }: { onPick: (t?: BillTemplate) => void }) {
  return (
    <div className="bill-templates">
      {TEMPLATES.map((t, i) => (
        <motion.button key={t.name} className="bill-tpl" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: Math.min(i, 12) * 0.02 }} whileTap={{ scale: 0.93 }} onClick={() => onPick(t)}>
          <span>{t.emoji}</span>
          {t.name}
        </motion.button>
      ))}
      <motion.button className="bill-tpl" whileTap={{ scale: 0.93 }} onClick={() => onPick()}>
        <span>✏️</span>
        Something else
      </motion.button>
    </div>
  )
}

function fromTemplate(t: BillTemplate | undefined, d: AppData): Partial<Planned> {
  if (!t) return { kind: 'bill', _picked: true } as Partial<Planned>
  const cat = d.categories.find((c) => c.name.toLowerCase() === (t.cat ?? '').toLowerCase() && c.kind === (t.kind === 'income' ? 'income' : 'expense'))
  const card = t.kind === 'card' ? d.accounts.find((a) => a.kind === 'card' && !a.archived) : undefined
  return {
    _picked: true,
    type: t.kind === 'income' ? 'income' : 'expense',
    kind: t.kind,
    note: t.name === 'Credit card bill' && card ? `${card.name} bill` : t.name,
    emoji: t.emoji,
    every: t.every,
    categoryId: cat?.id,
    varies: t.varies,
    auto: !!t.auto && !t.varies,
    remind: defaultRemind(t.kind),
    cardId: card?.id,
    accountId: d.accounts.find((a) => a.kind === 'bank' && !a.archived)?.id ?? d.accounts[0]?.id,
  } as Partial<Planned>
}

// ───────── add / edit ─────────
export function BillSheet({ d, edit, onClose }: { d: AppData; edit: Partial<Planned> | null; onClose: () => void }) {
  const { toast } = useUI()
  const [p, setP] = useState<Partial<Planned> & { _picked?: boolean }>({})
  const [key, setKey] = useState<unknown>(null)
  if (edit !== key) {
    setKey(edit)
    const today = dayKey(todayISO())
    setP({ type: 'expense', every: 'month', auto: false, active: true, next: today, accountId: d.accounts.find((a) => a.kind === 'bank')?.id ?? d.accounts[0]?.id, ...edit })
  }
  const choosing = !!edit && !p.id && !p._picked
  const kind = kindOfBill(p as Planned)
  const income = p.type === 'income' || p.type === 'deposit'
  const remind = p.remind ?? defaultRemind(kind)
  const cards = d.accounts.filter((a) => a.kind === 'card' && !a.archived)
  const set = (x: Partial<Planned>) => setP((o) => ({ ...o, ...x }))

  const save = async () => {
    const amount = Number(p.amount) || 0
    if (!amount && !p.varies) return toast('Enter the amount', '✏️')
    if (!p.note?.trim()) return toast('Give it a name', '✏️')
    if (!p.accountId) return toast('Choose an account', '✏️')
    const { _picked, ...rest } = p
    void _picked
    const total = Number(p.total) || undefined
    const paidSoFar = Number(p.paidSoFar) || undefined
    const row = { ...rest, amount, total, paidSoFar, note: p.note.trim(), remind, day: p.every === 'month' || p.every === 'year' ? new Date(p.next + 'T00:00').getDate() : undefined } as Planned
    if (p.id) await db.planned.update(p.id, row as never)
    else await db.planned.add(row)
    await setSetting('billsHint', 'done')
    toast(p.id ? 'Saved' : `${row.note} added — you'll get a reminder ${remind.includes(0) && remind.length === 1 ? 'on the day' : 'before it is due'}`, '🔔')
    onClose()
  }
  const remove = async () => {
    if (!(await confirmDialog({ title: `Delete ${p.note || 'this'}?`, text: 'Reminders for it stop. Past payments stay in your history.', ok: 'Delete', danger: true }))) return
    await db.planned.delete(p.id!)
    toast('Deleted', '🗑️')
    onClose()
  }

  // card due day: quick chips (1st, 5th, 10th…)
  const setDueDay = (day: number) => {
    const t = new Date()
    let y = t.getFullYear()
    let m = t.getMonth()
    if (day < t.getDate()) m += 1
    if (m > 11) (m = 0), (y += 1)
    const last = new Date(y, m + 1, 0).getDate()
    const z = (n: number) => String(n).padStart(2, '0')
    set({ next: `${y}-${z(m + 1)}-${z(Math.min(day, last))}`, day })
  }

  return (
    <Sheet open={!!edit} onClose={onClose} title={choosing ? 'What do you want to track?' : p.id ? `Edit ${p.note ?? ''}` : 'New reminder'} full>
      <AnimatePresence mode="wait" initial={false}>
        {choosing ? (
          <motion.div key="pick" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
            <TemplateGrid onPick={(t) => setP((o) => ({ ...o, ...fromTemplate(t, d) }))} />
          </motion.div>
        ) : (
          <motion.div key="form" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }}>
            <div className="bill-head">
              <span className="bill-emoji">{p.emoji ?? (income ? '💵' : '🧾')}</span>
              <input className="input bill-name" placeholder="Name — e.g. Netflix, Rent, Visa card" value={p.note ?? ''} onChange={(e) => set({ note: e.target.value })} maxLength={40} />
            </div>

            <div className="chips mb" style={{ flexWrap: 'nowrap', overflowX: 'auto' }}>
              {BILL_KINDS.map((k) => (
                <button key={k.kind} className={`chip${kind === k.kind ? ' on' : ''}`} onClick={() => set({ kind: k.kind, type: k.kind === 'income' ? 'income' : 'expense', remind: p.remind ?? defaultRemind(k.kind) })}>
                  {k.emoji} {k.label.replace(/s$/, '').replace('Credit card', 'Card')}
                </button>
              ))}
            </div>

            <div className="grid-2">
              <div className="field">
                <label>{p.varies ? 'Usual amount (optional)' : 'Amount'}</label>
                <input className="input num" inputMode="decimal" placeholder="0" value={p.amount || ''} onChange={(e) => set({ amount: e.target.value.replace(/[^0-9.]/g, '') as never })} />
              </div>
              <div className="field">
                <label>Repeats</label>
                <select className="input" value={p.every} onChange={(e) => set({ every: e.target.value as Planned['every'] })}>
                  <option value="week">Every week</option>
                  <option value="month">Every month</option>
                  <option value="year">Every year</option>
                  <option value="day">Every day</option>
                </select>
              </div>
            </div>
            <div className="row card" style={{ padding: '8px 14px', marginBottom: 12 }}>
              <div className="main">
                <div className="title">Amount changes each time</div>
                <div className="sub">Credit card statement, electricity…</div>
              </div>
              <Toggle on={!!p.varies} onChange={(varies) => set({ varies, auto: varies ? false : p.auto })} />
            </div>

            <div className="field">
              <label>{p.trial ? 'Free trial ends on' : kind === 'card' ? 'Payment due date' : income ? 'Next payday' : 'Next due date'}</label>
              <input className="input" type="date" value={p.next} onChange={(e) => set({ next: e.target.value, day: undefined })} />
              {(p.every === 'month' || kind === 'card') && (
                <div className="chips" style={{ marginTop: 8 }}>
                  <span className="muted" style={{ fontSize: 13, alignSelf: 'center' }}>
                    Every month on the
                  </span>
                  {[1, 5, 10, 15, 20, 25, 28].map((n) => (
                    <button key={n} className={`chip sm${new Date(p.next + 'T00:00').getDate() === n ? ' on' : ''}`} onClick={() => setDueDay(n)}>
                      {n}
                      {n === 1 ? 'st' : 'th'}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="field">
              <label>🔔 Remind me</label>
              <div className="chips">
                {REMIND_CHOICES.map((r) => (
                  <button key={r.d} className={`chip${remind.includes(r.d) ? ' on' : ''}`} onClick={() => set({ remind: remind.includes(r.d) ? remind.filter((x) => x !== r.d) : [...remind, r.d].sort((a, b) => b - a) })}>
                    {r.label}
                  </button>
                ))}
              </div>
              {remind.length === 0 && <div className="muted" style={{ fontSize: 13, marginTop: 6 }}>No reminders — it will only show in the list.</div>}
            </div>

            {kind === 'loan' && (
              <div className="grid-2">
                <div className="field">
                  <label>Total to repay</label>
                  <input className="input num" inputMode="decimal" placeholder="e.g. 50000" value={p.total || ''} onChange={(e) => set({ total: (e.target.value.replace(/[^0-9.]/g, '') || undefined) as never })} />
                </div>
                <div className="field">
                  <label>Already paid</label>
                  <input className="input num" inputMode="decimal" placeholder="0" value={p.paidSoFar || ''} onChange={(e) => set({ paidSoFar: (e.target.value.replace(/[^0-9.]/g, '') || undefined) as never })} />
                </div>
                {Number(p.total) > 0 && Number(p.amount) > 0 && (
                  <div className="muted" style={{ gridColumn: '1 / -1', fontSize: 13, marginTop: -6 }}>
                    <Amount value={Math.max(0, Number(p.total) - Number(p.paidSoFar || 0))} animated={false} /> left ·{' '}
                    {Math.ceil(Math.max(0, Number(p.total) - Number(p.paidSoFar || 0)) / Number(p.amount))} payments to go
                  </div>
                )}
              </div>
            )}

            {kind === 'card' && (
              <div className="field">
                <label>Which card</label>
                <div className="chips">
                  {cards.map((a) => (
                    <button key={a.id} className={`chip${p.cardId === a.id ? ' on' : ''}`} onClick={() => set({ cardId: a.id, note: p.note || `${a.name} bill` })}>
                      💳 {a.name} {cardOwed(a, d.txs) > 0 && <small>· owes <Amount value={cardOwed(a, d.txs)} animated={false} /></small>}
                    </button>
                  ))}
                  {!cards.length && <span className="muted" style={{ fontSize: 13 }}>Tip: add your card under More → Accounts to track its balance.</span>}
                </div>
              </div>
            )}

            <div className="field">
              <label>{income ? 'Into' : kind === 'card' ? 'Pay from' : 'Paid from'}</label>
              <div className="chips">
                {d.accounts
                  .filter((a) => !a.archived && a.id !== p.cardId)
                  .map((a) => (
                    <button key={a.id} className={`chip${p.accountId === a.id ? ' on' : ''}`} onClick={() => set({ accountId: a.id })}>
                      {a.emoji} {a.name}
                    </button>
                  ))}
              </div>
            </div>

            <div className="field">
              <label>Category</label>
              <div className="chips" style={{ maxHeight: 120, overflowY: 'auto' }}>
                {d.categories
                  .filter((c) => c.kind === (income ? 'income' : 'expense') && !c.archived)
                  .map((c) => (
                    <button key={c.id} className={`chip${p.categoryId === c.id ? ' on' : ''}`} onClick={() => set({ categoryId: c.id })}>
                      {c.emoji} {c.name}
                    </button>
                  ))}
              </div>
            </div>

            <AttachField value={p.photo} onChange={(photo) => set({ photo })} />

            <div className="list mb">
              {kind === 'subscription' && (
                <div className="row">
                  <div className="main">
                    <div className="title">🎁 It's a free trial</div>
                    <div className="sub">Get reminded to cancel before you're charged</div>
                  </div>
                  <Toggle on={!!p.trial} onChange={(trial) => set({ trial, remind: trial ? [1, 0] : remind })} />
                </div>
              )}
              {!p.varies && (
                <div className="row">
                  <div className="main">
                    <div className="title">Record it by itself</div>
                    <div className="sub">{p.auto ? 'Added to your history on the due date' : 'Off — you tap “Paid” when you pay'}</div>
                  </div>
                  <Toggle on={!!p.auto} onChange={(auto) => set({ auto })} />
                </div>
              )}
              {p.id && (
                <div className="row">
                  <div className="main">
                    <div className="title">Active</div>
                    <div className="sub">Pause it without deleting</div>
                  </div>
                  <Toggle on={!!p.active} onChange={(active) => set({ active })} />
                </div>
              )}
            </div>

            <button className="btn primary block" onClick={save}>
              <Icon name="check" /> {p.id ? 'Save' : 'Add reminder'}
            </button>
            {p.id && (
              <>
                <div className="grid-2 mt">
                  <button
                    className="btn"
                    onClick={async () => {
                      const amount = Number(p.amount)
                      if (!amount) return toast('Enter the amount you paid', '✏️')
                      await markPaid({ ...(p as Planned), amount }, amount)
                      toast(income ? 'Recorded ✓' : 'Paid ✓ — moved to the next date', '✅')
                      onClose()
                    }}
                  >
                    ✅ {income ? 'Received' : 'Paid'} now
                  </button>
                  <button
                    className="btn"
                    onClick={async () => {
                      await skipOnce(p as Planned)
                      toast('Skipped this time', '⏭️')
                      onClose()
                    }}
                  >
                    ⏭️ Skip once
                  </button>
                </div>
                <button className="btn danger block mt" onClick={remove}>
                  <Icon name="trash" size={18} /> Delete
                </button>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </Sheet>
  )
}

// ───────── everywhere: a small "coming up" strip (Tracking, Overview) ─────────
export function BillsStrip({ d }: { d: AppData }) {
  const { push } = useUI()
  const list = useMemo(() => upcoming(d.planned, 14).slice(0, 6), [d.planned])
  const hidden = d.settings.billsHint === 'hidden'
  if (!list.length) {
    if (d.planned.length || hidden) return null
    return (
      <motion.div className="bills-hint" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
        <span style={{ fontSize: 26 }}>🧾</span>
        <button className="grow" onClick={() => openNewBill()} style={{ textAlign: 'left' }}>
          <b>Never miss a bill</b>
          <div className="muted" style={{ fontSize: 13 }}>
            Add subscriptions, rent and card due dates — get reminded before each one.
          </div>
        </button>
        <button className="btn primary sm" onClick={() => openNewBill()}>
          Add
        </button>
        <button className="icon-btn sm" aria-label="Hide" onClick={() => setSetting('billsHint', 'hidden')}>
          <Icon name="close" size={14} />
        </button>
      </motion.div>
    )
  }
  return (
    <div className="bills-strip">
      <div className="bills-strip-head">
        <span>🧾 Coming up</span>
        <button className="link" onClick={() => push('bills')}>
          See all
        </button>
      </div>
      <div className="bills-strip-row">
        {list.map(({ p, days }, i) => (
          <motion.button key={p.id} className={`bill-chip due-${dueTone(days)}`} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }} onClick={() => openBill(p.id!)}>
            <span className="bill-chip-e">{emojiOf(p, d.catMap)}</span>
            <span className="bill-chip-t">{nameOf(p, d.catMap)}</span>
            <span className="bill-chip-d">{dueLabel(days, p.next)}</span>
            {!p.varies && <Amount value={p.amount} animated={false} className="bill-chip-a" />}
          </motion.button>
        ))}
        <button className="bill-chip add" onClick={() => openNewBill()}>
          <span className="bill-chip-e">＋</span>
          <span className="bill-chip-t">Add</span>
        </button>
      </div>
    </div>
  )
}

/** the "new bill" sheet, reachable from every screen */
export function BillSheetHost({ d }: { d: AppData }) {
  const [edit, setEdit] = useState<Partial<Planned> | null>(null)
  const planned = useRef(d.planned)
  planned.current = d.planned
  useEffect(() => {
    const h = () => setEdit({})
    const one = (e: Event) => {
      const p = planned.current.find((x) => x.id === (e as CustomEvent<number>).detail)
      if (p) setEdit(p)
    }
    window.addEventListener('mony-new-bill', h)
    window.addEventListener('mony-open-bill', one)
    return () => (window.removeEventListener('mony-new-bill', h), window.removeEventListener('mony-open-bill', one))
  }, [])
  return <BillSheet d={d} edit={edit} onClose={() => setEdit(null)} />
}

