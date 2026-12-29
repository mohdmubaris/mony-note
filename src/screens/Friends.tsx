import { AnimatePresence, motion } from 'framer-motion'
import { useMemo, useRef, useState } from 'react'
import { AttachField } from '../components/AttachField'
import { Icon } from '../components/Icon'
import { canPickContact, parseVCard, pickContact } from '../lib/contacts'
import { Amount, ColorPick, confirmDialog, Empty, Reveal, Screen, Segmented, Sheet, spring, Toggle } from '../components/ui'
import { SpacesHome } from './Spaces'
import { db } from '../db'
import { dayKey, num, prettyDay, todayISO, toLocalISO } from '../lib/format'
import { allCurrencies, currencyLabel } from '../lib/fx'
import { getCurrency } from '../lib/format'
import { CurrencyPick } from './Investments'
import { curOf, curText, debtCur, deleteDebt, initials, owesText, PERSON_COLORS, pinDebtCurrencies, saveDebt, sendReminder, settleUp, summarize, summarizeAll, type CurTotal, type PersonSummary } from '../lib/ledger'
import { useUI, type AppData } from '../store'
import { ScreenWidgets } from './Widgets'
import type { Debt, Person } from '../types'

const WhatsAppIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M17.5 14.4c-.3-.1-1.7-.8-2-.9-.3-.1-.5-.1-.7.1-.2.3-.8.9-.9 1.1-.2.2-.3.2-.6.1-.3-.1-1.2-.5-2.3-1.4-.9-.8-1.4-1.7-1.6-2-.2-.3 0-.5.1-.6l.4-.5c.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.9-2.1c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.4s1.1 2.8 1.2 3c.1.2 2.1 3.2 5.1 4.5 2.5 1 3 .8 3.6.8.6-.1 1.7-.7 2-1.4.2-.7.2-1.2.2-1.4-.1-.1-.3-.2-.6-.3zM12 21.8c-1.8 0-3.5-.5-5-1.4l-.4-.2-3.7 1 1-3.6-.2-.4c-1-1.6-1.5-3.4-1.5-5.2C2.2 6.6 6.6 2.2 12 2.2c2.6 0 5.1 1 6.9 2.9 1.8 1.8 2.9 4.3 2.9 6.9 0 5.4-4.4 9.8-9.8 9.8zM20.5 3.5C18.2 1.2 15.2 0 12 0 5.4 0 0 5.4 0 12c0 2.1.6 4.2 1.6 6L0 24l6.2-1.6c1.8 1 3.8 1.5 5.8 1.5 6.6 0 12-5.4 12-12 0-3.2-1.2-6.2-3.5-8.4z" />
  </svg>
)

// ───────── avatar ─────────
export function PersonAvatar({ p, size = 44 }: { p: Pick<Person, 'name' | 'color' | 'emoji'>; size?: number }) {
  return (
    <span style={{ width: size, height: size, borderRadius: '50%', flexShrink: 0, display: 'grid', placeItems: 'center', background: `linear-gradient(145deg, ${p.color}, color-mix(in srgb, ${p.color} 60%, #000))`, color: '#fff', fontWeight: 800, fontSize: p.emoji ? size * 0.5 : size * 0.38 }}>
      {p.emoji || initials(p.name) || '?'}
    </span>
  )
}

function dueLabel(due: string) {
  const today = dayKey(todayISO())
  const days = Math.round((new Date(due + 'T00:00').getTime() - new Date(today + 'T00:00').getTime()) / 86400000)
  if (days < 0) return { text: `${-days}d overdue`, color: 'var(--red)' }
  if (days === 0) return { text: 'due today', color: 'var(--orange)' }
  if (days <= 3) return { text: `due in ${days}d`, color: 'var(--orange)' }
  return { text: `due ${new Date(due + 'T00:00').toLocaleDateString('en-US', { day: 'numeric', month: 'short' })}`, color: 'var(--text-2)' }
}

type Filter = 'all' | 'get' | 'give' | 'overdue' | 'settled'

// ───────────────────────── Friends tab ─────────────────────────
export function Friends({ d }: { d: AppData }) {
  const { push } = useUI()
  const [filter, setFilter] = useState<Filter>('all')
  const [q, setQ] = useState('')
  const [entry, setEntry] = useState<Partial<Debt> | null>(null)
  const [personEdit, setPersonEdit] = useState<Partial<Person> | null>(null)
  const sum = useMemo(() => summarizeAll(d.people, d.debts), [d.people, d.debts])
  const [view, setView] = useState<'ledger' | 'shared'>(() => (localStorage.getItem('friends-view') as 'shared') || 'ledger')
  const switchView = (v: 'ledger' | 'shared') => {
    setView(v)
    localStorage.setItem('friends-view', v)
  }
  if (view === 'shared')
    return (
      <Screen title="Shared">
        <div className="mb">
          <Segmented value={view} onChange={switchView} options={[{ value: 'ledger', label: 'Friends ledger' }, { value: 'shared', label: 'Shared spaces' }]} />
        </div>
        <SpacesHome d={d} />
      </Screen>
    )

  const rows = sum.rows
    .filter((r) => (filter === 'get' ? r.byCur.some((b) => b.balance > 0) : filter === 'give' ? r.byCur.some((b) => b.balance < 0) : filter === 'settled' ? r.byCur.length === 0 : filter === 'overdue' ? r.byCur.some((b) => b.overdue > 0) : true))
    .filter((r) => !q || r.person.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.overdue - a.overdue || Math.abs(b.balance) - Math.abs(a.balance) || (b.lastActivity ?? '').localeCompare(a.lastActivity ?? ''))

  return (
    <Screen
      title="Friends"
      right={
        <motion.button whileTap={{ scale: 0.88 }} className="icon-btn" onClick={() => setPersonEdit({})} aria-label="Add friend">
          <Icon name="plus" />
        </motion.button>
      }
    >
      <div className="mb">
        <Segmented value={view} onChange={switchView} options={[{ value: 'ledger', label: 'Friends ledger' }, { value: 'shared', label: 'Shared spaces' }]} />
      </div>
      <ScreenWidgets d={d} place="friends" />
      {/* summary */}
      <Reveal>
        <div className="card glassy" style={{ padding: 18 }}>
          <div className="grid-2" style={{ gap: 14 }}>
            <button className="led-tot" onClick={() => setFilter(filter === 'get' ? 'all' : 'get')} style={{ outline: filter === 'get' ? '2px solid var(--green)' : 'none' }}>
              <span className="muted">You'll get</span>
              <CurLines list={sum.byCur} side="get" mixed={sum.mixed} total={sum.get} color="var(--green)" />
              {!sum.mixed && sum.overdueGet > 0 && <small style={{ color: 'var(--red)' }}>⏰ {num(sum.overdueGet)} overdue</small>}
            </button>
            <button className="led-tot" onClick={() => setFilter(filter === 'give' ? 'all' : 'give')} style={{ outline: filter === 'give' ? '2px solid var(--red)' : 'none' }}>
              <span className="muted">You'll give</span>
              <CurLines list={sum.byCur} side="give" mixed={sum.mixed} total={sum.give} color="var(--red)" />
              {!sum.mixed && sum.overdueGive > 0 && <small style={{ color: 'var(--red)' }}>⏰ {num(sum.overdueGive)} overdue</small>}
            </button>
          </div>
          {sum.get + sum.give > 0 && (
            <>
              <div className="led-bar">
                <motion.i initial={{ width: 0 }} animate={{ width: `${(sum.get / (sum.get + sum.give)) * 100}%` }} transition={{ duration: 0.8 }} style={{ background: 'var(--green)' }} />
                <motion.i initial={{ width: 0 }} animate={{ width: `${(sum.give / (sum.get + sum.give)) * 100}%` }} transition={{ duration: 0.8 }} style={{ background: 'var(--red)' }} />
              </div>
              {sum.mixed ? (
                <div className="led-nets">
                  {sum.byCur.map((t) => (
                    <div key={t.cur} className="muted">
                      Net {t.cur}: <b style={{ color: t.net >= 0 ? 'var(--green)' : 'var(--red)' }}><Amount value={t.net} sign animated={false} currency={t.cur} /></b> {t.net >= 0 ? 'in your favour' : 'you owe'}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="muted center" style={{ fontSize: 13.5, marginTop: 8 }}>
                  Net: <b style={{ color: sum.net >= 0 ? 'var(--green)' : 'var(--red)' }}><Amount value={sum.net} sign animated={false} /></b> {sum.net >= 0 ? 'in your favour' : 'you owe overall'}
                </div>
              )}
            </>
          )}
        </div>
      </Reveal>

      {d.people.filter((p) => !p.archived).length === 0 ? (
        <Empty
          emoji="🤝"
          title="Lend & borrow, without awkwardness"
          text="Keep track of money you give to friends and money you borrow. Add a friend, then tap “I gave” or “I got”."
          action={
            <button className="btn primary" onClick={() => setPersonEdit({})}>
              <Icon name="plus" /> Add a friend
            </button>
          }
        />
      ) : (
        <>
          <div className="hstack mt" style={{ gap: 10, flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: '1 1 200px' }}>
              <Icon name="search" size={17} style={{ position: 'absolute', left: 13, top: 16, color: 'var(--text-2)' }} />
              <input className="input" style={{ paddingLeft: 38, height: 48 }} placeholder="Search friends" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>
          <div className="chips" style={{ margin: '10px 0 4px' }}>
            {(
              [
                ['all', 'All'],
                ['get', '🟢 Owes me'],
                ['give', '🔴 I owe'],
                ['overdue', '⏰ Overdue'],
                ['settled', '✓ Settled'],
              ] as [Filter, string][]
            ).map(([f, l]) => (
              <button key={f} className={`chip${filter === f ? ' on' : ''}`} onClick={() => setFilter(f)}>
                {l}
              </button>
            ))}
          </div>
          <div className="list mt">
            <AnimatePresence initial={false}>
              {rows.map((r) => (
                <PersonRow key={r.person.id} r={r} onClick={() => push('person', { id: r.person.id })} />
              ))}
            </AnimatePresence>
            {!rows.length && <div className="muted center" style={{ padding: 24 }}>No friends match.</div>}
          </div>
        </>
      )}

      <div className="card mt" style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <span style={{ fontSize: 22 }}>🔒</span>
        <p className="muted" style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5 }}>
          Your friends list and amounts are private and stay on your device. Nothing is shared with your friends unless you send a reminder.
        </p>
      </div>

      <motion.button className="fab" onClick={() => setEntry({})} aria-label="New entry" initial={{ scale: 0 }} animate={{ scale: 1 }} whileTap={{ scale: 0.88 }} transition={spring}>
        <Icon name="swap" stroke={2.4} />
      </motion.button>

      <EntrySheet d={d} entry={entry} onClose={() => setEntry(null)} />
      <PersonSheet person={personEdit} onClose={() => setPersonEdit(null)} onCreated={(id) => push('person', { id })} />
    </Screen>
  )
}

function PersonRow({ r, onClick }: { r: PersonSummary; onClick: () => void }) {
  const due = r.nextDue ? dueLabel(r.nextDue) : null
  return (
    <motion.button layout className="row" onClick={onClick} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} style={{ minHeight: 68 }}>
      <PersonAvatar p={r.person} />
      <div className="main">
        <div className="title" style={{ fontWeight: 600 }}>
          {r.person.name}
        </div>
        <div className="sub">
          {r.byCur.length === 0 ? (
            <span style={{ color: 'var(--green)' }}>✓ All settled</span>
          ) : due ? (
            <span style={{ color: due.color, fontWeight: due.color !== 'var(--text-2)' ? 600 : 400 }}>{due.text}</span>
          ) : r.lastActivity ? (
            `Last: ${prettyDay(dayKey(r.lastActivity))}`
          ) : (
            'No entries yet'
          )}
        </div>
      </div>
      <div style={{ textAlign: 'right' }}>
        {r.byCur.length === 1 && (
          <>
            <div style={{ fontWeight: 750, color: r.balance > 0 ? 'var(--green)' : 'var(--red)' }}>
              <Amount value={Math.abs(r.byCur[0].balance)} animated={false} currency={r.byCur[0].cur} />
            </div>
            <div className="muted" style={{ fontSize: 12 }}>
              {r.balance > 0 ? 'owes you' : 'you owe'}
            </div>
          </>
        )}
        {r.byCur.length > 1 &&
          r.byCur.map((b) => (
            <div key={b.cur} style={{ fontWeight: 700, fontSize: 14.5, color: b.balance > 0 ? 'var(--green)' : 'var(--red)' }}>
              <span className="muted" style={{ fontSize: 11.5, fontWeight: 500 }}>{b.balance > 0 ? 'owes you ' : 'you owe '}</span>
              <Amount value={Math.abs(b.balance)} animated={false} currency={b.cur} />
            </div>
          ))}
      </div>
    </motion.button>
  )
}

// ───────────────────────── One friend ─────────────────────────
export function PersonDetail({ d, id }: { d: AppData; id: number }) {
  const { toast, pop } = useUI()
  const person = d.people.find((p) => p.id === id)
  const [entry, setEntry] = useState<Partial<Debt> | null>(null)
  const [edit, setEdit] = useState<Partial<Person> | null>(null)
  const s = useMemo(() => (person ? summarize(person, d.debts) : null), [person, d.debts])
  const history = useMemo(() => {
    const list = d.debts.filter((x) => x.personId === id).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
    const runs = new Map<string, number>()
    return list
      .map((x) => {
        const cur = debtCur(x, person)
        const run = (runs.get(cur) ?? 0) + (x.kind === 'gave' ? x.amount : -x.amount)
        runs.set(cur, run)
        return { x, cur, run: Math.round(run * 100) / 100 }
      })
      .reverse()
  }, [d.debts, id, person])
  const multi = useMemo(() => new Set(history.map((h) => h.cur)).size > 1, [history])
  if (!person || !s)
    return (
      <Screen title="Friend" back pushed>
        <Empty emoji="🤷" title="Not found" />
      </Screen>
    )
  const color = s.balance > 0 ? 'var(--green)' : s.balance < 0 ? 'var(--red)' : 'var(--text-2)'
  return (
    <Screen
      title={person.name}
      back
      pushed
      right={
        <motion.button whileTap={{ scale: 0.88 }} className="icon-btn" onClick={() => setEdit(person)} aria-label="Edit friend">
          <Icon name="edit" />
        </motion.button>
      }
    >
      <motion.div className="card glassy center" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} style={{ padding: 24 }}>
        <div style={{ display: 'inline-block' }}>
          <PersonAvatar p={person} size={72} />
        </div>
        {s.byCur.length <= 1 ? (
          <>
            <div className="muted" style={{ marginTop: 12, fontSize: 15 }}>
              {s.balance > 0 ? `${person.name} owes you` : s.balance < 0 ? `You owe ${person.name}` : 'All settled up'}
            </div>
            <div style={{ fontSize: 40, fontWeight: 800, color, letterSpacing: '-0.03em', fontFamily: 'var(--font-display)' }}>
              {s.byCur.length === 0 ? '✓' : <Amount value={Math.abs(s.byCur[0].balance)} currency={s.byCur[0].cur} />}
            </div>
          </>
        ) : (
          // several currencies: each one on its own line, never converted or added together
          <div className="led-multi">
            {s.byCur.map((b) => (
              <div key={b.cur} className="led-multi-row">
                <span className="muted">{b.balance > 0 ? `${person.name} owes you` : `You owe ${person.name}`}</span>
                <b style={{ color: b.balance > 0 ? 'var(--green)' : 'var(--red)' }}>
                  <Amount value={Math.abs(b.balance)} currency={b.cur} />
                </b>
              </div>
            ))}
          </div>
        )}
        {s.byCur
          .filter((b) => b.overdue > 0)
          .map((b) => (
            <div key={b.cur} className="tag" style={{ '--c': 'var(--red)', marginTop: 6 } as React.CSSProperties}>
              ⏰ <Amount value={b.overdue} animated={false} currency={b.cur} /> overdue
            </div>
          ))}
        {s.nextDue && !s.overdue && <div className="muted" style={{ fontSize: 13.5, marginTop: 4 }}>{dueLabel(s.nextDue).text}</div>}

        <div className="grid-2" style={{ marginTop: 18 }}>
          <motion.button whileTap={{ scale: 0.96 }} className="btn led-gave" onClick={() => setEntry({ personId: id, kind: 'gave' })}>
            <Icon name="arrowUp" stroke={2.6} size={20} /> I gave
          </motion.button>
          <motion.button whileTap={{ scale: 0.96 }} className="btn led-got" onClick={() => setEntry({ personId: id, kind: 'got' })}>
            <Icon name="arrowDown" stroke={2.6} size={20} /> I got
          </motion.button>
        </div>
        <div className={s.byCur.length ? 'grid-2 mt' : 'mt'}>
          {s.byCur.length > 0 && (
            <button
              className="btn sm"
              onClick={async () => {
                if (!(await confirmDialog({ title: 'Settle up?', text: [owesText(s, 1) && `Mark that ${person.name} paid you back ${owesText(s, 1)}.`, owesText(s, -1) && `Mark that you paid ${person.name} back ${owesText(s, -1)}.`].filter(Boolean).join(' '), ok: 'Settle up' }))) return
                await settleUp(s)
                toast('All settled! 🎉', '🤝')
              }}
            >
              <Icon name="check" size={17} /> Settle up
            </button>
          )}
          {/* WhatsApp (or share sheet) with a polite message + a link to our history */}
          <motion.button
            whileTap={{ scale: 0.96 }}
            className={`btn sm wa-btn${s.balance === 0 ? ' block' : ''}`}
            onClick={async () => {
              const myName = ((d.settings.profile as { name?: string } | undefined)?.name ?? '').split(' ')[0]
              const how = await sendReminder(s, { debts: d.debts, myName })
              if (how === 'copied') toast('Message + history link copied — paste it in any chat', '📋')
              else if (how === 'share') toast('Pick WhatsApp to send it', '💬')
            }}
          >
            <WhatsAppIcon /> {s.balance > 0 ? 'Remind on WhatsApp' : s.balance < 0 ? 'Message on WhatsApp' : 'Share history'}
          </motion.button>
        </div>
        {!person.phone && <div className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>Add {person.name}'s number (✏️) to open their WhatsApp chat directly.</div>}
      </motion.div>

      {person.phone && (
        <div className="hstack mt" style={{ justifyContent: 'center', gap: 8 }}>
          <a className="chip" href={`tel:${person.phone.replace(/[^\d+]/g, '')}`}>
            📞 {person.phone}
          </a>
        </div>
      )}

      <div className="section-title">History</div>
      {history.length === 0 ? (
        <div className="card muted center">No entries yet. Tap “I gave” or “I got”.</div>
      ) : (
        <div className="list">
          {history.map(({ x, run, cur }) => {
            const due = x.dueDate ? dueLabel(x.dueDate) : null
            const open = s.open.find((o) => o.debt.id === x.id)
            return (
              <button key={x.id} className="row" onClick={() => setEntry(x)} style={{ minHeight: 64 }}>
                <span className="ico-box" style={{ background: x.kind === 'gave' ? 'var(--red)' : 'var(--green)' }}>
                  <Icon name={x.kind === 'gave' ? 'arrowUp' : 'arrowDown'} stroke={2.6} />
                </span>
                <div className="main">
                  <div className="title">
                    {x.kind === 'gave' ? 'You gave' : 'You got'}
                    {x.note ? <span className="muted"> · {x.note}</span> : null}
                  </div>
                  <div className="sub">
                    {prettyDay(dayKey(x.date))}
                    {x.txId ? ' · 👛 in account' : ''}
                    {x.photo ? ' · 📎' : ''}
                    {due && open && <span style={{ color: due.color }}> · {due.text}</span>}
                    {open && open.left < x.amount && <span> · {num(open.left)} left</span>}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 700, color: x.kind === 'gave' ? 'var(--red)' : 'var(--green)' }}>
                    {multi ? <Amount value={x.amount} animated={false} currency={cur} /> : <Amount value={x.amount} animated={false} cur={false} />}
                  </div>
                  <div className="muted" style={{ fontSize: 11.5 }}>
                    bal {run > 0 ? '+' : ''}
                    {num(run)}
                    {multi ? ` ${cur}` : ''}
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      )}
      <p className="note">Red = money you gave · Green = money you got. “bal” shows the running balance (+ they owe you, − you owe them){multi ? ', separately for each currency' : ''}.</p>

      <EntrySheet d={d} entry={entry} onClose={() => setEntry(null)} />
      <PersonSheet person={edit} onClose={() => setEdit(null)} onDeleted={pop} />
    </Screen>
  )
}

// ───────────────────────── Add / edit an entry ─────────────────────────
export function EntrySheet({ d, entry, onClose }: { d: AppData; entry: Partial<Debt> | null; onClose: () => void }) {
  return (
    <Sheet open={!!entry} onClose={onClose} title={entry?.id ? 'Edit entry' : 'New entry'} full>
      {entry && <EntryForm key={entry.id ?? 'n' + entry.personId + entry.kind} d={d} entry={entry} onClose={onClose} />}
    </Sheet>
  )
}

function EntryForm({ d, entry, onClose }: { d: AppData; entry: Partial<Debt>; onClose: () => void }) {
  const { toast, celebrate } = useUI()
  const people = d.people.filter((p) => !p.archived)
  const [personId, setPersonId] = useState<number | undefined>(entry.personId)
  const [newName, setNewName] = useState('')
  const [newPhone, setNewPhone] = useState<string | undefined>()
  const vcfIn = useRef<HTMLInputElement>(null)
  // picked from contacts: use the friend if they are already in my ledger, otherwise fill in a new one
  const applyContact = (c: { name?: string; phone?: string } | null) => {
    if (!c?.name && !c?.phone) return
    const digits = (s?: string) => (s ?? '').replace(/\D/g, '').slice(-9)
    const have = people.find((p) => (c.phone && p.phone && digits(p.phone) === digits(c.phone)) || (c.name && p.name.toLowerCase() === c.name.toLowerCase()))
    if (have) {
      setPersonId(have.id)
      setNewName('')
      toast(`${have.name} is already in your friends`, '👋')
    } else {
      setPersonId(undefined)
      setNewName(c.name ?? '')
      setNewPhone(c.phone)
    }
  }
  const fromContacts = async () => {
    try {
      if (!canPickContact()) return vcfIn.current?.click()
      applyContact(await pickContact())
    } catch {
      toast('Allow access to contacts to pick a friend', '📇')
    }
  }
  const [kind, setKind] = useState<Debt['kind']>(entry.kind ?? 'gave')
  const [amount, setAmount] = useState(entry.amount ? String(entry.amount) : '')
  const [date, setDate] = useState(entry.date ?? toLocalISO(new Date()))
  const [due, setDue] = useState(entry.dueDate ?? '')
  const [note, setNote] = useState(entry.note ?? '')
  const [photo, setPhoto] = useState(entry.photo)
  const [inAccount, setInAccount] = useState(entry.id ? !!entry.txId : !!d.settings.ledgerAccountDefault)
  const [accountId, setAccountId] = useState<number | undefined>(entry.accountId ?? d.accounts.find((a) => !a.archived)?.id)
  const [shake, setShake] = useState(0)

  const person = people.find((p) => p.id === personId)
  const s = person ? summarize(person, d.debts.filter((x) => x.id !== entry.id)) : null
  const plusDays = (n: number) => {
    const t = new Date()
    t.setDate(t.getDate() + n)
    return toLocalISO(t).slice(0, 10)
  }

  // currency: every entry keeps its own currency (INR and AED with the same friend are kept apart, never converted)
  const base = getCurrency()
  const personCur = person ? curOf(person) : base
  // a new entry starts in the currency last used with this friend
  const lastCur = useMemo(() => {
    const mine = d.debts.filter((x) => x.personId === personId).sort((a, b) => b.createdAt - a.createdAt)[0]
    return mine ? debtCur(mine, person) : undefined
  }, [d.debts, personId, person])
  const [pickedCur, setPickedCur] = useState<string | null>(entry.id ? debtCur(entry, person) : null)
  const entryCur = pickedCur ?? lastCur ?? personCur
  const curBal = s?.byCur.find((b) => b.cur === entryCur)
  // what this entry means, in plain words (in the currency of this entry)
  const curBalOf = () => curBal?.balance ?? 0
  const name = person?.name ?? (newName || 'your friend')
  const meaning =
    kind === 'gave'
      ? curBalOf() < 0
        ? `You're paying ${name} back`
        : `You're lending to ${name}`
      : curBalOf() > 0
        ? `${name} is paying you back`
        : `You're borrowing from ${name}`

  const save = async () => {
    const amt = parseFloat(amount)
    let pid = personId
    if (!pid && newName.trim()) pid = await db.people.add({ name: newName.trim(), phone: newPhone || undefined, currency: entryCur !== base ? entryCur : undefined, color: PERSON_COLORS[d.people.length % PERSON_COLORS.length], createdAt: Date.now() })
    if (!pid || !amt) {
      setShake((x) => x + 1)
      return
    }
    const pname = person?.name ?? newName.trim()
    await saveDebt(
      { ...(entry as Debt), personId: pid, kind, amount: amt, currency: entryCur, date, dueDate: due || undefined, note: note.trim() || undefined, photo, accountId: inAccount ? accountId : undefined, createdAt: entry.createdAt ?? Date.now() },
      { recordInAccount: inAccount, personName: pname, currency: entryCur },
    )
    const ledgerCur = entryCur
    onClose()
    setTimeout(() => celebrate(kind === 'gave' ? 'withdrawal' : 'deposit', amt), 360)
    // the toast waits until the money animation is done, so they never overlap
    setTimeout(() => toast(kind === 'gave' ? `Recorded: you gave ${pname} ${ledgerCur} ${num(amt)}` : `Recorded: you got ${ledgerCur} ${num(amt)} from ${pname}`, '🤝'), 1450)
  }

  return (
    <>
      {/* who */}
      {!entry.id && (
        <div className="field">
          <label>Friend</label>
          <div className="chips">
            <button className={`chip${!personId ? ' on' : ''}`} onClick={() => setPersonId(undefined)}>
              <Icon name="plus" size={16} /> New friend
            </button>
            {people.map((p) => (
              <button key={p.id} className={`chip${personId === p.id ? ' on' : ''}`} style={{ '--c': p.color, paddingLeft: 6 } as React.CSSProperties} onClick={() => (setPersonId(personId === p.id ? undefined : p.id), setNewName(''))}>
                <PersonAvatar p={p} size={26} /> {p.name}
              </button>
            ))}
          </div>
          {!personId && (
            <div className="entry-who mt">
              <input autoFocus className="input" placeholder="New friend's name" value={newName} onChange={(e) => (setNewName(e.target.value), setNewPhone(undefined))} />
              <motion.button type="button" whileTap={{ scale: 0.94 }} className="entry-contact" onClick={fromContacts} aria-label="Pick from contacts">
                <Icon name="contact" size={20} />
                <span>Contacts</span>
              </motion.button>
            </div>
          )}
          {!personId && newPhone && <div className="muted" style={{ fontSize: 13, margin: '6px 6px 0' }}>📞 {newPhone}</div>}
          <input
            ref={vcfIn}
            type="file"
            accept=".vcf,text/vcard,text/x-vcard"
            hidden
            onChange={async (e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              const c = parseVCard(await file.text())
              if (c) applyContact(c)
              else toast("Couldn't read that contact card", '🤔')
            }}
          />
        </div>
      )}

      {/* direction */}
      <div className="grid-2" style={{ marginBottom: 6 }}>
        <motion.button whileTap={{ scale: 0.96 }} className={`btn led-gave${kind === 'gave' ? '' : ' off'}`} onClick={() => setKind('gave')}>
          <Icon name="arrowUp" stroke={2.6} size={20} /> I gave
        </motion.button>
        <motion.button whileTap={{ scale: 0.96 }} className={`btn led-got${kind === 'got' ? '' : ' off'}`} onClick={() => setKind('got')}>
          <Icon name="arrowDown" stroke={2.6} size={20} /> I got
        </motion.button>
      </div>
      <AnimatePresence mode="wait">
        <motion.p key={meaning} className="center" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} style={{ margin: '8px 0 14px', fontWeight: 600, color: kind === 'gave' ? 'var(--red)' : 'var(--green)' }}>
          {meaning}
        </motion.p>
      </AnimatePresence>

      <motion.div key={shake} animate={shake ? { x: [0, -10, 10, -6, 6, 0] } : {}} className="field">
        <div className="amt-label">
          <label>Amount</label>
          <select className="cur-mini" value={entryCur} onChange={(e) => setPickedCur(e.target.value)} aria-label="Currency of this entry">
            {[...new Set([entryCur, ...(s?.byCur.map((b) => b.cur) ?? []), personCur, base, ...allCurrencies()])].map((c) => (
              <option key={c} value={c}>
                {currencyLabel(c)}
              </option>
            ))}
          </select>
        </div>
        <input autoFocus={!!entry.personId} className="input num" inputMode="decimal" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} style={{ fontSize: 30, fontWeight: 800, height: 66, color: kind === 'gave' ? 'var(--red)' : 'var(--green)' }} />
        {person && s && s.byCur.some((b) => b.cur !== entryCur) && (
          <div className="muted" style={{ fontSize: 13.5, margin: '6px 6px 0' }}>
            Kept in {entryCur}, apart from {name}'s {s.byCur.filter((b) => b.cur !== entryCur).map((b) => b.cur).join(' / ')} balance
          </div>
        )}
        {curBal && (
          <button className="chip" style={{ alignSelf: 'flex-start', marginTop: 4 }} onClick={() => setAmount(String(Math.abs(curBal.balance)))}>
            Use full balance · {entryCur} {num(Math.abs(curBal.balance))}
          </button>
        )}
      </motion.div>

      <div className="grid-2">
        <div className="field">
          <label>Date</label>
          <input className="input" type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="field">
          <label>{kind === 'gave' ? 'Expected back by' : 'Pay back by'} (optional)</label>
          <input className="input" type="date" value={due} min={date.slice(0, 10)} onChange={(e) => setDue(e.target.value)} />
        </div>
      </div>
      <div className="chips" style={{ marginTop: -4, marginBottom: 12 }}>
        {[
          ['1 week', 7],
          ['2 weeks', 14],
          ['1 month', 30],
          ['3 months', 90],
        ].map(([l, n]) => (
          <button key={l} className={`chip${due === plusDays(n as number) ? ' on' : ''}`} style={{ height: 32, fontSize: 13 }} onClick={() => setDue(plusDays(n as number))}>
            {l}
          </button>
        ))}
        {due && (
          <button className="chip" style={{ height: 32, fontSize: 13 }} onClick={() => setDue('')}>
            No due date
          </button>
        )}
      </div>

      <div className="field">
        <label>Note (optional)</label>
        <input className="input" placeholder={kind === 'gave' ? 'e.g. Rent share, dinner, emergency' : 'e.g. Borrowed for car repair'} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>

      <AttachField value={photo} onChange={setPhoto} />

      <div className="list mb">
        <div className="row">
          <div className="main">
            <div className="title">Also update my account</div>
            <div className="sub">{kind === 'gave' ? 'Takes the money out of your wallet / bank' : 'Adds the money to your wallet / bank'}</div>
          </div>
          <Toggle on={inAccount} onChange={setInAccount} />
        </div>
        {inAccount && (
          <div className="row">
            <div className="chips" style={{ padding: 0 }}>
              {d.accounts
                .filter((a) => !a.archived)
                .map((a) => (
                  <button key={a.id} className={`chip${accountId === a.id ? ' on' : ''}`} onClick={() => setAccountId(a.id)}>
                    {a.emoji} {a.name}
                  </button>
                ))}
            </div>
          </div>
        )}
      </div>

      <button className="btn block" style={{ color: '#fff', background: kind === 'gave' ? 'var(--red)' : 'var(--green)' }} onClick={save}>
        <Icon name="check" /> Save
      </button>
      {entry.id && (
        <button
          className="btn danger block mt"
          onClick={async () => {
            if (!(await confirmDialog({ title: 'Delete this entry?', text: entry.txId ? 'The linked account transaction is removed too.' : undefined, ok: 'Delete', danger: true }))) return
            await deleteDebt(entry as Debt)
            onClose()
          }}
        >
          <Icon name="trash" size={18} /> Delete entry
        </button>
      )}
    </>
  )
}

// ───────────────────────── Add / edit a friend ─────────────────────────
export function PersonSheet({ person, onClose, onCreated, onDeleted }: { person: Partial<Person> | null; onClose: () => void; onCreated?: (id: number) => void; onDeleted?: () => void }) {
  const { toast } = useUI()
  const [p, setP] = useState<Partial<Person>>({})
  const [key, setKey] = useState<unknown>(null)
  if (person !== key) {
    setKey(person)
    setP({ color: PERSON_COLORS[Math.floor(Math.random() * PERSON_COLORS.length)], ...person })
  }
  const vcf = useRef<HTMLInputElement>(null)
  const fromContacts = async () => {
    try {
      if (!canPickContact()) return vcf.current?.click()
      const c = await pickContact()
      if (c) setP((x) => ({ ...x, name: c.name ?? x.name, phone: c.phone ?? x.phone }))
    } catch {
      toast('Allow access to contacts to pick a friend', '📇')
    }
  }
  const save = async () => {
    if (!p.name?.trim()) return toast('Type a name', '✏️')
    const base = getCurrency()
    const newCur = p.currency && p.currency !== base ? p.currency : undefined
    const row = { name: p.name.trim().slice(0, 60), color: p.color!, emoji: p.emoji || undefined, phone: p.phone?.trim() || undefined, note: p.note?.trim() || undefined, currency: newCur }
    if (p.id) {
      // the currency is only the default for NEW entries: existing ones keep their own currency (nothing is converted)
      const oldCur = curOf(person ?? undefined)
      if (oldCur !== (newCur ?? base)) await pinDebtCurrencies(p.id, oldCur)
      await db.people.update(p.id, row)
      onClose()
    } else {
      const id = await db.people.add({ ...row, createdAt: Date.now() })
      onClose()
      if (id != null) onCreated?.(id)
    }
  }
  return (
    <Sheet open={!!person} onClose={onClose} title={p.id ? 'Edit friend' : 'Add a friend'}>
      <div className="center" style={{ marginBottom: 14 }}>
        <div style={{ display: 'inline-block' }}>
          <PersonAvatar p={{ name: p.name || '?', color: p.color ?? '#888', emoji: p.emoji }} size={68} />
        </div>
      </div>
      {!p.id && (
        <div className="grid-2 mb">
          <motion.button whileTap={{ scale: 0.96 }} className="friend-src" onClick={fromContacts}>
            <span className="ic" style={{ background: 'var(--green)' }}>
              <Icon name="contact" size={20} />
            </span>
            <b>From contacts</b>
            <small>{canPickContact() ? 'Pick name & number' : 'Import a contact card'}</small>
          </motion.button>
          <motion.button whileTap={{ scale: 0.96 }} className="friend-src" onClick={() => document.getElementById('friend-name')?.focus()}>
            <span className="ic" style={{ background: 'var(--accent)' }}>
              <Icon name="edit" size={20} />
            </span>
            <b>Custom friend</b>
            <small>Type any name</small>
          </motion.button>
          <input
            ref={vcf}
            type="file"
            accept=".vcf,text/vcard,text/x-vcard"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              const c = parseVCard(await f.text())
              if (c) setP((x) => ({ ...x, name: c.name ?? x.name, phone: c.phone ?? x.phone }))
              else toast("Couldn't read that contact card", '🤔')
            }}
          />
        </div>
      )}
      <div className="field">
        <label>Name</label>
        <input id="friend-name" className="input" placeholder="e.g. Ali, Sara, Roommate" value={p.name ?? ''} onChange={(e) => setP({ ...p, name: e.target.value })} />
      </div>
      <div className="field">
        <label>Usual currency</label>
        <CurrencyPick value={p.currency || getCurrency()} onChange={(c) => setP((x) => ({ ...x, currency: c }))} />
        <span className="muted" style={{ fontSize: 12.5, margin: '2px 4px 0' }}>For new entries. Each entry can have its own currency (e.g. INR and AED), and each currency gets its own balance.</span>
      </div>
      <div className="field">
        <label>Avatar (optional)</label>
        <div className="chips" style={{ paddingBottom: 2 }}>
          <button className={`chip${!p.emoji ? ' on' : ''}`} onClick={() => setP({ ...p, emoji: undefined })}>
            Initials
          </button>
          {['🙂', '😎', '👩', '👨', '🧑‍💼', '👵', '👴', '🧒', '❤️', '🏠', '💼', '⚽'].map((e) => (
            <button key={e} className={`chip${p.emoji === e ? ' on' : ''}`} style={{ fontSize: 19, padding: '0 10px' }} onClick={() => setP({ ...p, emoji: e })}>
              {e}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <label>Phone / WhatsApp (optional, for reminders)</label>
        <input className="input" type="tel" placeholder="+971 50 123 4567" value={p.phone ?? ''} onChange={(e) => setP({ ...p, phone: e.target.value })} />
      </div>
      <div className="field">
        <label>Color</label>
        <ColorPick value={p.color ?? ''} onPick={(color) => setP({ ...p, color })} />
      </div>
      <div className="field">
        <label>Note (optional)</label>
        <input className="input" placeholder="e.g. Colleague, cousin" value={p.note ?? ''} onChange={(e) => setP({ ...p, note: e.target.value })} />
      </div>
      <button className="btn primary block" onClick={save}>
        <Icon name="check" /> {p.id ? 'Save' : 'Add friend'}
      </button>
      {p.id && (
        <button
          className="btn danger block mt"
          onClick={async () => {
            const n = await db.debts.where('personId').equals(p.id!).count()
            if (!(await confirmDialog({ title: `Delete ${p.name}?`, text: n ? `${n} entries with ${p.name} will be deleted too (linked account transactions are kept).` : undefined, ok: 'Delete', danger: true }))) return
            await db.transaction('rw', [db.people, db.debts], async () => {
              await db.debts.where('personId').equals(p.id!).delete()
              await db.people.delete(p.id!)
            })
            onClose()
            onDeleted?.()
          }}
        >
          <Icon name="trash" size={18} /> Delete friend
        </button>
      )}
    </Sheet>
  )
}

/** The amount of one side ("get" / "give"): one line per currency when friends use different currencies */
function CurLines({ list, side, mixed, total, color }: { list: CurTotal[]; side: 'get' | 'give'; mixed: boolean; total: number; color: string }) {
  if (!mixed)
    return (
      <b style={{ color }}>
        <Amount value={total} />
      </b>
    )
  const rows = list.filter((t) => t[side] > 0)
  if (!rows.length)
    return (
      <b style={{ color }}>
        <Amount value={0} />
      </b>
    )
  return (
    <span className="cur-lines">
      {rows.map((t) => {
        const od = side === 'get' ? t.overdueGet : t.overdueGive
        return (
          <span key={t.cur} className="cur-line">
            <b style={{ color }}>
              <Amount value={t[side]} currency={t.cur} />
            </b>
            {od > 0 && <small style={{ color: 'var(--red)' }}>⏰ {num(od)} overdue</small>}
          </span>
        )
      })}
    </span>
  )
}

/** Small summary card for the Overview tab */
export function LedgerCard({ d }: { d: AppData }) {
  const { setTab } = useUI()
  const sum = useMemo(() => summarizeAll(d.people, d.debts), [d.people, d.debts])
  if (!d.people.length) return null
  return (
    <motion.button whileTap={{ scale: 0.985 }} className="card" onClick={() => setTab('friends')} style={{ width: '100%', textAlign: 'left' }}>
      <div className="grid-2">
        <div>
          <div className="muted" style={{ fontSize: 13.5 }}>You'll get</div>
          <div style={{ fontSize: 22, fontWeight: 750 }}>
            <CurLines list={sum.byCur} side="get" mixed={sum.mixed} total={sum.get} color="var(--green)" />
          </div>
        </div>
        <div>
          <div className="muted" style={{ fontSize: 13.5 }}>You'll give</div>
          <div style={{ fontSize: 22, fontWeight: 750 }}>
            <CurLines list={sum.byCur} side="give" mixed={sum.mixed} total={sum.give} color="var(--red)" />
          </div>
        </div>
      </div>
      {sum.overdueGet + sum.overdueGive > 0 && (
        <div style={{ marginTop: 10, color: 'var(--red)', fontSize: 13.5, fontWeight: 600 }}>
          ⏰ Overdue: {sum.mixed ? curText(sum.byCur.map((t) => ({ cur: t.cur, v: t.overdueGet + t.overdueGive }))) : num(sum.overdueGet + sum.overdueGive)}
        </div>
      )}
      <div className="hstack" style={{ marginTop: 12, gap: -6 }}>
        {sum.rows
          .filter((r) => r.balance !== 0)
          .slice(0, 6)
          .map((r, i) => (
            <span key={r.person.id} style={{ marginLeft: i ? -8 : 0, border: '2px solid var(--card)', borderRadius: '50%' }}>
              <PersonAvatar p={r.person} size={30} />
            </span>
          ))}
      </div>
    </motion.button>
  )
}
