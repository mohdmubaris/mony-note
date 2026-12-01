import { useLiveQuery } from 'dexie-react-hooks'
import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useMemo, useState } from 'react'
import { Icon } from '../components/Icon'
import { Amount, confirmDialog, Empty, Reveal, Screen, Segmented, Sheet, Toggle } from '../components/ui'
import { db } from '../db'
import { authConfigured } from '../lib/auth'
import { dayKey, num, prettyDay, prettyTime, todayISO } from '../lib/format'
import { buildShareItems, createInvite, createSpace, KIND_META, leaveSpace, MEMBER_COLORS, myDisplayName, removeMember, updateMine, updateSharing } from '../lib/spaces'
import { useUI, type AppData } from '../store'
import type { SharedPayload, Sharing, Space, SpaceItem, SpaceKind } from '../types'
import { Spinner } from './Auth'

type Tx = Extract<SharedPayload, { kind: 'tx' }>
type ItemOf<K extends SharedPayload['kind']> = SpaceItem & { data: Extract<SharedPayload, { kind: K }> }
const of = <K extends SharedPayload['kind']>(items: SpaceItem[], k: K) => items.filter((i) => i.data.kind === k) as ItemOf<K>[]

function useSpaceItems(sid: string) {
  return useLiveQuery(() => db.spaceItems.where('sid').equals(sid).toArray(), [sid]) ?? []
}

/** Member names & colors: from their own profile item, falling back to the membership list */
function memberInfo(space: Space, items: SpaceItem[]) {
  const map = new Map<string, { name: string; color: string }>()
  space.members.forEach((m, i) => map.set(m.uid, { name: m.uid === space.myUid ? 'You' : m.name, color: MEMBER_COLORS[i % MEMBER_COLORS.length] }))
  for (const p of of(items, 'profile')) if (p.owner !== space.myUid) map.set(p.owner, { name: p.data.name, color: p.data.color })
  return map
}

/** Rounded icon tile for a space type (heart · house · key · plane · people) */
export function SpaceIcon({ kind, size = 48 }: { kind: SpaceKind; size?: number }) {
  const k = KIND_META[kind] ?? KIND_META.group
  return (
    <span style={{ width: size, height: size, borderRadius: size * 0.3, flexShrink: 0, display: 'grid', placeItems: 'center', color: '#fff', background: `linear-gradient(145deg, ${k.color}, color-mix(in srgb, ${k.color} 55%, #000))`, boxShadow: `0 6px 18px color-mix(in srgb, ${k.color} 35%, transparent)` }}>
      <Icon name={k.icon} size={size * 0.5} stroke={2.2} />
    </span>
  )
}

function Dot({ color, size = 10 }: { color: string; size?: number }) {
  return <span style={{ width: size, height: size, borderRadius: '50%', background: color, display: 'inline-block', flexShrink: 0 }} />
}

function MemberStack({ space, items, size = 30 }: { space: Space; items: SpaceItem[]; size?: number }) {
  const info = memberInfo(space, items)
  return (
    <span className="hstack" style={{ gap: 0 }}>
      {space.members.slice(0, 5).map((m, i) => {
        const x = info.get(m.uid)!
        return (
          <span key={m.uid} title={x.name} style={{ marginLeft: i ? -8 : 0, width: size, height: size, borderRadius: '50%', background: x.color, color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: size * 0.42, border: '2px solid var(--card)' }}>
            {x.name[0]?.toUpperCase()}
          </span>
        )
      })}
    </span>
  )
}

const monthKey = () => todayISO().slice(0, 7)

// ───────────────────────── list of my spaces (Friends tab → Shared) ─────────────────────────
export function SpacesHome({ d }: { d: AppData }) {
  const { push, toast } = useUI()
  const spaces = useLiveQuery(() => db.spaces.toArray(), []) ?? []
  const [create, setCreate] = useState(false)
  const [join, setJoin] = useState(false)
  const signedIn = (d.settings.session as { mode?: string } | null)?.mode === 'account'

  return (
    <>
      {spaces.length === 0 ? (
        <motion.div className="empty" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <div className="hstack" style={{ justifyContent: 'center', gap: 10, marginBottom: 14 }}>
            {(Object.keys(KIND_META) as SpaceKind[]).map((k, i) => (
              <motion.span key={k} initial={{ scale: 0 }} animate={{ scale: 1, y: [0, -4, 0] }} transition={{ scale: { delay: i * 0.06, type: 'spring' }, y: { delay: 0.6 + i * 0.15, duration: 2.4, repeat: Infinity } }}>
                <SpaceIcon kind={k} size={44} />
              </motion.span>
            ))}
          </div>
          <h4>Manage money together</h4>
          <p>Share with your partner, family, roommates, friends or a travel group. Each person chooses exactly what they share — protected with end-to-end encryption.</p>
          <div className="mt">
            <button className="btn primary" onClick={() => (signedIn && authConfigured ? setCreate(true) : toast(authConfigured ? 'Sign in to an account to share with others' : 'Sharing needs online accounts — connect Firebase first', '🔐'))}>
              <Icon name="plus" /> Create a shared space
            </button>
          </div>
        </motion.div>
      ) : (
        <div className="vstack">
          {spaces.map((s) => (
            <SpaceCard key={s.id} s={s} d={d} onClick={() => push('space', { id: s.id })} />
          ))}
          <div className="grid-2">
            <button className="btn" onClick={() => (signedIn && authConfigured ? setCreate(true) : toast('Sign in to an account to share with others', '🔐'))}>
              <Icon name="plus" size={18} /> New space
            </button>
            <button className="btn" onClick={() => (signedIn && authConfigured ? setJoin(true) : toast('Sign in to an account to join', '🔐'))}>
              <Icon name="share" size={18} /> Join with link
            </button>
          </div>
        </div>
      )}
      <div className="card mt" style={{ display: 'flex', gap: 12 }}>
        <span style={{ fontSize: 22 }}>🔐</span>
        <p className="muted" style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5 }}>
          Shared data is end-to-end encrypted: only the members' phones can read it — not even Money Note. You decide what you share, and can change or pause it anytime.
        </p>
      </div>
      <CreateSpaceSheet open={create} onClose={() => setCreate(false)} onCreated={(id) => push('space', { id })} />
      <JoinSheet open={join} onClose={() => setJoin(false)} />
    </>
  )
}

function SpaceCard({ s, d: _d, onClick }: { s: Space; d: AppData; onClick: () => void }) {
  const items = useSpaceItems(s.id)
  const month = monthKey()
  const spent = of(items, 'tx').filter((t) => t.data.type === 'expense' && t.data.date.startsWith(month)).reduce((a, t) => a + t.data.amount, 0)
  void _d
  return (
    <motion.button whileTap={{ scale: 0.985 }} className="card" onClick={onClick} style={{ width: '100%', textAlign: 'left', display: 'flex', gap: 14, alignItems: 'center' }} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <SpaceIcon kind={s.kind} />
      <div className="grow" style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 17 }}>
          {s.name}
        </div>
        <div className="muted" style={{ fontSize: 13.5 }}>
          {s.members.length} member{s.members.length === 1 ? '' : 's'} · {s.sharing.paused ? '⏸ your sharing is paused' : 'spent together this month'}
        </div>
        <div className="hstack" style={{ marginTop: 8, justifyContent: 'space-between' }}>
          <MemberStack space={s} items={items} size={26} />
          <b style={{ color: 'var(--red)' }}>
            <Amount value={spent} animated={false} />
          </b>
        </div>
      </div>
      {!s.key && !s.demo && <span className="tag" style={{ '--c': 'var(--orange)' } as React.CSSProperties}>waiting for key</span>}
    </motion.button>
  )
}

function CreateSpaceSheet({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const { toast } = useUI()
  const [kind, setKind] = useState<SpaceKind>('couple')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Sheet open={open} onClose={onClose} title="New shared space">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: 8, marginBottom: 14 }}>
        {(Object.keys(KIND_META) as SpaceKind[]).map((k) => (
          <motion.button key={k} whileTap={{ scale: 0.94 }} onClick={() => setKind(k)} className="card" style={{ padding: 12, textAlign: 'center', background: kind === k ? 'color-mix(in srgb, var(--accent) 16%, var(--card-2))' : 'var(--card-2)', outline: kind === k ? '2px solid var(--accent)' : 'none' }}>
            <div style={{ display: 'grid', placeItems: 'center', marginBottom: 6 }}><SpaceIcon kind={k} size={40} /></div>
            <div style={{ fontWeight: 700, fontSize: 14 }}>{KIND_META[k].label}</div>
          </motion.button>
        ))}
      </div>
      <p className="muted" style={{ margin: '-4px 4px 12px', fontSize: 13.5 }}>{KIND_META[kind].hint}</p>
      <div className="field">
        <label>Name</label>
        <input className="input" placeholder={kind === 'couple' ? 'Us' : kind === 'trip' ? 'Georgia trip 2026' : 'Our home'} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
      </div>
      <button
        className="btn primary block"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try {
            const s = await createSpace(name.trim() || KIND_META[kind].label, kind, kind, await myDisplayName())
            onClose()
            onCreated(s.id)
          } catch (e) {
            toast((e as Error).message, '⚠️')
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy ? <Spinner /> : 'Create'}
      </button>
    </Sheet>
  )
}

/** finds the invite code inside a link or a whole pasted WhatsApp message */
const inviteCode = (text: string) => text.match(/join=([A-Za-z0-9]{10,40}\.[a-f0-9]{24,80})/)?.[1] ?? null

function JoinSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { toast } = useUI()
  const [text, setText] = useState('')
  const code = inviteCode(text)
  const go = (c: string) => {
    window.dispatchEvent(new CustomEvent('mony-join', { detail: c }))
    setText('')
    onClose()
  }
  return (
    <Sheet open={open} onClose={onClose} title="Join a space">
      <p className="muted center" style={{ marginTop: 0, lineHeight: 1.5 }}>
        Opening the invite link joins automatically. If it opened somewhere else, paste the link or the whole message here.
      </p>
      <motion.button
        whileTap={{ scale: 0.97 }}
        className="btn primary block mb"
        onClick={async () => {
          try {
            const t = await navigator.clipboard.readText()
            const c = inviteCode(t)
            if (c) go(c)
            else (setText(t), toast('No invite link found in what you copied', '🤔'))
          } catch {
            toast('Long-press the box below and choose Paste', '📋')
          }
        }}
      >
        <Icon name="clipboard" size={18} /> Paste invite & join
      </motion.button>
      <textarea className="input" rows={3} placeholder="…or paste it here" value={text} onChange={(e) => setText(e.target.value)} />
      <button className="btn block mt" disabled={!code} onClick={() => code && go(code)}>
        {code ? 'Join now' : 'Waiting for a link'}
      </button>
    </Sheet>
  )
}

// ───────────────────────── one space ─────────────────────────
type SpaceTab = 'overview' | 'activity' | 'plans' | 'sharing'

export function SpaceDetail({ d, id }: { d: AppData; id: string }) {
  const space = useLiveQuery(() => db.spaces.get(id), [id])
  const items = useSpaceItems(id)
  const [tab, setTab] = useState<SpaceTab>('overview')
  if (space === undefined) return null
  if (!space)
    return (
      <Screen title="Space" back pushed>
        <Empty emoji="👋" title="You're no longer in this space" />
      </Screen>
    )
  return (
    <Screen title={space.name} back pushed right={!space.demo && space.ownerId ? <InviteButton space={space} /> : undefined} subtitle={<span className="hstack" style={{ gap: 12 }}><SpaceIcon kind={space.kind} size={34} /><MemberLine space={space} items={items} /></span>}>
      {!space.key && !space.demo && (
        <div className="card mb" style={{ border: '1px solid color-mix(in srgb, var(--orange) 50%, transparent)' }}>
          <b>🔑 Waiting for the secure key</b>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>Another member's app delivers the encryption key to you automatically the next time they open Money Note.</p>
        </div>
      )}
      <div className="mb">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'overview', label: 'Overview' },
            { value: 'activity', label: 'Activity' },
            { value: 'plans', label: 'Budgets' },
            { value: 'sharing', label: 'Sharing' },
          ]}
        />
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
          {tab === 'overview' && <SpaceOverview space={space} items={items} />}
          {tab === 'activity' && <SpaceActivity space={space} items={items} />}
          {tab === 'plans' && <SpacePlans space={space} items={items} d={d} />}
          {tab === 'sharing' && <SpaceSharing space={space} items={items} d={d} />}
        </motion.div>
      </AnimatePresence>
    </Screen>
  )
}

function MemberLine({ space, items }: { space: Space; items: SpaceItem[] }) {
  const info = memberInfo(space, items)
  return (
    <span className="hstack" style={{ gap: 10, flexWrap: 'wrap' }}>
      {space.members.map((m) => (
        <span key={m.uid} className="hstack" style={{ gap: 5 }}>
          <Dot color={info.get(m.uid)!.color} /> {info.get(m.uid)!.name}
          {m.role === 'owner' && <span className="tag" style={{ fontSize: 10 }}>owner</span>}
        </span>
      ))}
    </span>
  )
}

function SpaceOverview({ space, items }: { space: Space; items: SpaceItem[] }) {
  const info = memberInfo(space, items)
  const month = monthKey()
  const txs = of(items, 'tx').filter((t) => t.data.date.startsWith(month))
  const spentBy = new Map<string, number>()
  const inBy = new Map<string, number>()
  for (const t of txs) {
    if (t.data.type === 'expense') spentBy.set(t.owner, (spentBy.get(t.owner) ?? 0) + t.data.amount)
    if (t.data.type === 'income') inBy.set(t.owner, (inBy.get(t.owner) ?? 0) + t.data.amount)
  }
  const spent = [...spentBy.values()].reduce((a, b) => a + b, 0)
  const income = [...inBy.values()].reduce((a, b) => a + b, 0)
  const cats = new Map<string, { emoji: string; color: string; v: number }>()
  for (const t of txs) if (t.data.type === 'expense') {
    const k = t.data.cat?.name ?? 'Other'
    const c = cats.get(k) ?? { emoji: t.data.cat?.emoji ?? '📦', color: t.data.cat?.color ?? '#888', v: 0 }
    c.v += t.data.amount
    cats.set(k, c)
  }
  const top = [...cats.entries()].sort((a, b) => b[1].v - a[1].v).slice(0, 6)
  const accounts = of(items, 'account')
  const ledgers = of(items, 'ledger')
  return (
    <div className="vstack">
      <Reveal>
        <div className="card glassy">
          <div className="grid-2">
            <div>
              <div className="muted" style={{ fontSize: 13.5 }}>Spent together · {new Date().toLocaleDateString('en-US', { month: 'long' })}</div>
              <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--red)' }}>
                <Amount value={spent} />
              </div>
            </div>
            <div>
              <div className="muted" style={{ fontSize: 13.5 }}>Income shared</div>
              <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--green)' }}>
                <Amount value={income} />
              </div>
            </div>
          </div>
          {spent > 0 && (
            <>
              <div style={{ display: 'flex', height: 12, borderRadius: 6, overflow: 'hidden', gap: 2, marginTop: 14 }}>
                {[...spentBy.entries()].map(([uid, v]) => (
                  <motion.i key={uid} initial={{ width: 0 }} animate={{ width: `${(v / spent) * 100}%` }} transition={{ duration: 0.8 }} style={{ background: info.get(uid)?.color ?? '#888' }} />
                ))}
              </div>
              <div className="vstack" style={{ gap: 6, marginTop: 10 }}>
                {[...spentBy.entries()].map(([uid, v]) => (
                  <div key={uid} className="hstack" style={{ justifyContent: 'space-between', fontSize: 14 }}>
                    <span className="hstack" style={{ gap: 8 }}>
                      <Dot color={info.get(uid)?.color ?? '#888'} /> {info.get(uid)?.name ?? 'Member'}
                    </span>
                    <span className="num">
                      <Amount value={v} animated={false} /> · {Math.round((v / spent) * 100)}%
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </Reveal>

      {top.length > 0 && (
        <Reveal>
          <div className="card">
            <b>Where the money goes</b>
            <div className="vstack" style={{ gap: 10, marginTop: 10 }}>
              {top.map(([name, c], i) => (
                <div key={name}>
                  <div className="hstack" style={{ justifyContent: 'space-between', fontSize: 14.5, marginBottom: 5 }}>
                    <span>
                      {c.emoji} {name}
                    </span>
                    <span className="muted num">
                      <Amount value={c.v} animated={false} cur={false} />
                    </span>
                  </div>
                  <div className="progress" style={{ height: 6 }}>
                    <motion.i initial={{ width: 0 }} animate={{ width: `${(c.v / top[0][1].v) * 100}%` }} transition={{ delay: i * 0.05, duration: 0.7 }} style={{ '--c': c.color } as React.CSSProperties} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Reveal>
      )}

      {accounts.length > 0 && (
        <div className="list">
          {accounts.map((a) => (
            <div key={a.key} className="row">
              <span className="ico">{a.data.emoji}</span>
              <div className="main">
                <div className="title">{a.data.name}</div>
                <div className="sub hstack" style={{ gap: 6 }}>
                  <Dot color={info.get(a.owner)?.color ?? '#888'} size={8} /> shared by {info.get(a.owner)?.name}
                </div>
              </div>
              <b>
                <Amount value={a.data.balance} animated={false} />
              </b>
            </div>
          ))}
        </div>
      )}
      {ledgers.length > 0 && (
        <div className="card">
          <b>🤝 Friends ledger</b>
          {ledgers.map((l) => (
            <div key={l.key} style={{ marginTop: 8, fontSize: 14 }}>
              <span className="hstack" style={{ gap: 6 }}>
                <Dot color={info.get(l.owner)?.color ?? '#888'} size={8} /> {info.get(l.owner)?.name}: will get <b style={{ color: 'var(--green)' }}>{num(l.data.get)}</b> · will give <b style={{ color: 'var(--red)' }}>{num(l.data.give)}</b>
              </span>
              {l.data.people?.map((p) => (
                <div key={p.name} className="muted" style={{ marginLeft: 16 }}>
                  {p.name}: {p.balance > 0 ? `owes ${num(p.balance)}` : `is owed ${num(-p.balance)}`}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      {spent === 0 && income === 0 && !accounts.length && <div className="card muted center">Nothing shared yet this month.</div>}
    </div>
  )
}

function SpaceActivity({ space, items }: { space: Space; items: SpaceItem[] }) {
  const info = memberInfo(space, items)
  const [who, setWho] = useState<string>('all')
  const txs = of(items, 'tx')
    .filter((t) => who === 'all' || t.owner === who)
    .sort((a, b) => b.data.date.localeCompare(a.data.date))
    .slice(0, 300)
  const groups = new Map<string, ItemOf<'tx'>[]>()
  for (const t of txs) {
    const k = dayKey(t.data.date)
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k)!.push(t)
  }
  const sign = (t: Tx) => (t.type === 'income' || t.type === 'deposit' ? 1 : -1)
  return (
    <>
      <div className="chips mb">
        <button className={`chip${who === 'all' ? ' on' : ''}`} onClick={() => setWho('all')}>
          Everyone
        </button>
        {space.members.map((m) => (
          <button key={m.uid} className={`chip${who === m.uid ? ' on' : ''}`} style={{ '--c': info.get(m.uid)?.color } as React.CSSProperties} onClick={() => setWho(m.uid)}>
            <Dot color={info.get(m.uid)?.color ?? '#888'} /> {info.get(m.uid)?.name}
          </button>
        ))}
      </div>
      {!txs.length && <Empty emoji="🫙" title="No shared activity yet" text="Transactions appear here as members record them — live." />}
      {[...groups.entries()].map(([day, list]) => (
        <div key={day}>
          <div className="section-title" style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-2)', margin: '18px 8px 8px' }}>
            {prettyDay(day)}
          </div>
          <div className="list">
            {list.map((t) => (
              <div key={t.key} className="row">
                <span className="ico" style={{ position: 'relative' }}>
                  {t.data.cat?.emoji ?? (t.data.type === 'income' ? '💰' : '💸')}
                  <span style={{ position: 'absolute', right: -4, bottom: -2, width: 12, height: 12, borderRadius: '50%', background: info.get(t.owner)?.color, border: '2px solid var(--card)' }} />
                </span>
                <div className="main">
                  <div className="title">{t.data.note || t.data.cat?.name || t.data.type}</div>
                  <div className="sub">
                    {info.get(t.owner)?.name} · {prettyTime(t.data.date)}
                    {t.data.note && t.data.cat ? ` · ${t.data.cat.name}` : ''}
                  </div>
                </div>
                <b className={sign(t.data) > 0 ? 'amt-pos' : 'amt-neg'}>
                  <Amount value={sign(t.data) * t.data.amount} sign animated={false} cur={false} />
                </b>
              </div>
            ))}
          </div>
        </div>
      ))}
    </>
  )
}

// ───────── shared budgets & joint goals ─────────
function SpacePlans({ space, items, d }: { space: Space; items: SpaceItem[]; d: AppData }) {
  const { toast, celebrate } = useUI()
  const info = memberInfo(space, items)
  const [newBudget, setNewBudget] = useState(false)
  const [newGoal, setNewGoal] = useState(false)
  const [contrib, setContrib] = useState<{ id: string; name: string } | null>(null)
  const budgets = of(items, 'sbudget')
  const goals = of(items, 'sgoal')
  const contribs = of(items, 'contrib')
  const txs = of(items, 'tx').filter((t) => t.data.type === 'expense')
  const periodStart = (p: 'weekly' | 'monthly') => {
    const s = new Date()
    s.setHours(0, 0, 0, 0)
    if (p === 'monthly') s.setDate(1)
    else s.setDate(s.getDate() - ((s.getDay() + 6) % 7))
    return dayKey(new Date(s.getTime() - s.getTimezoneOffset() * 60000).toISOString())
  }
  return (
    <div className="vstack">
      <div className="hstack" style={{ justifyContent: 'space-between' }}>
        <b style={{ fontSize: 18 }}>Shared budgets</b>
        <button className="btn sm" onClick={() => setNewBudget(true)}>
          <Icon name="plus" size={16} /> Budget
        </button>
      </div>
      {!budgets.length && <div className="card muted">Create a budget you manage together — it counts everyone's shared spending.</div>}
      {budgets.map((b) => {
        const from = periodStart(b.data.period)
        const rel = txs.filter((t) => dayKey(t.data.date) >= from && (!b.data.categories.length || b.data.categories.includes(t.data.cat?.name ?? '')))
        const spent = rel.reduce((a, t) => a + t.data.amount, 0)
        const pct = b.data.amount ? spent / b.data.amount : 0
        const by = new Map<string, number>()
        rel.forEach((t) => by.set(t.owner, (by.get(t.owner) ?? 0) + t.data.amount))
        return (
          <div key={b.key} className="card">
            <div className="hstack" style={{ justifyContent: 'space-between' }}>
              <b>
                {b.data.emoji} {b.data.name}
              </b>
              <span className="muted" style={{ fontSize: 13 }}>
                {b.data.period} · by {info.get(b.owner)?.name}
              </span>
            </div>
            <div style={{ fontSize: 20, fontWeight: 750, margin: '6px 0', color: pct > 1 ? 'var(--red)' : 'var(--text)' }}>
              <Amount value={spent} animated={false} /> <span className="muted" style={{ fontSize: 14, fontWeight: 500 }}>of {num(b.data.amount)}</span>
            </div>
            <div style={{ display: 'flex', height: 10, borderRadius: 5, overflow: 'hidden', background: 'var(--card-3)' }}>
              {[...by.entries()].map(([uid, v]) => (
                <motion.i key={uid} initial={{ width: 0 }} animate={{ width: `${Math.min(100, (v / Math.max(b.data.amount, spent)) * 100)}%` }} style={{ background: info.get(uid)?.color }} />
              ))}
            </div>
            <div className="muted" style={{ fontSize: 13, marginTop: 6 }}>
              {pct > 1 ? `Over by ${num(spent - b.data.amount)}` : `${num(b.data.amount - spent)} left`} · {b.data.categories.length ? b.data.categories.join(', ') : 'all shared expenses'}
            </div>
            {b.owner === space.myUid && (
              <button className="muted" style={{ fontSize: 13, marginTop: 6 }} onClick={async () => updateMine(space, { ...space.mine, budgets: space.mine.budgets.filter((x) => x.id !== b.data.id) })}>
                Remove budget
              </button>
            )}
          </div>
        )
      })}

      <div className="hstack" style={{ justifyContent: 'space-between', marginTop: 8 }}>
        <b style={{ fontSize: 18 }}>Joint goals</b>
        <button className="btn sm" onClick={() => setNewGoal(true)}>
          <Icon name="plus" size={16} /> Goal
        </button>
      </div>
      {!goals.length && <div className="card muted">Save together for a holiday, a car or a new home.</div>}
      {goals.map((g) => {
        const list = contribs.filter((c) => c.data.goalId === g.data.id)
        const saved = list.reduce((a, c) => a + c.data.amount, 0)
        const by = new Map<string, number>()
        list.forEach((c) => by.set(c.owner, (by.get(c.owner) ?? 0) + c.data.amount))
        return (
          <div key={g.key} className="card">
            <div className="hstack" style={{ gap: 12 }}>
              <span style={{ fontSize: 34 }}>{saved >= g.data.target ? '🏆' : g.data.emoji}</span>
              <div className="grow">
                <b>{g.data.name}</b>
                <div style={{ fontSize: 15 }}>
                  <Amount value={saved} animated={false} /> <span className="muted">of {num(g.data.target)}</span>
                </div>
              </div>
              <button className="btn sm" style={{ background: 'color-mix(in srgb, var(--purple) 18%, transparent)', color: 'var(--purple)' }} onClick={() => setContrib({ id: g.data.id, name: g.data.name })}>
                + Add
              </button>
            </div>
            <div style={{ display: 'flex', height: 10, borderRadius: 5, overflow: 'hidden', background: 'var(--card-3)', marginTop: 10 }}>
              {[...by.entries()].map(([uid, v]) => (
                <motion.i key={uid} initial={{ width: 0 }} animate={{ width: `${Math.min(100, (v / g.data.target) * 100)}%` }} style={{ background: info.get(uid)?.color }} />
              ))}
            </div>
            <div className="hstack muted" style={{ gap: 12, fontSize: 13, marginTop: 6, flexWrap: 'wrap' }}>
              {[...by.entries()].map(([uid, v]) => (
                <span key={uid} className="hstack" style={{ gap: 5 }}>
                  <Dot color={info.get(uid)?.color ?? '#888'} size={8} /> {info.get(uid)?.name} {num(v)}
                </span>
              ))}
            </div>
          </div>
        )
      })}

      <BudgetForm
        open={newBudget}
        d={d}
        onClose={() => setNewBudget(false)}
        onSave={async (b) => {
          await updateMine(space, { ...space.mine, budgets: [...space.mine.budgets, b] })
          toast('Shared budget created', '🎯')
        }}
      />
      <GoalForm
        open={newGoal}
        onClose={() => setNewGoal(false)}
        onSave={async (g) => {
          await updateMine(space, { ...space.mine, goals: [...space.mine.goals, g] })
          toast('Joint goal created', '🏔️')
        }}
      />
      <ContribForm
        goal={contrib}
        d={d}
        onClose={() => setContrib(null)}
        onSave={async (amount, accountId) => {
          const id = crypto.randomUUID()
          await updateMine(space, { ...space.mine, contribs: [...space.mine.contribs, { id, goalId: contrib!.id, amount, date: dayKey(todayISO()) }] })
          if (accountId != null) await db.transactions.add({ type: 'saving', amount, date: todayISO(), accountId, note: `${space.name}: ${contrib!.name}`, source: 'manual', createdAt: Date.now() })
          celebrate('saving', amount)
        }}
      />
    </div>
  )
}

function BudgetForm({ open, d, onClose, onSave }: { open: boolean; d: AppData; onClose: () => void; onSave: (b: { id: string; name: string; emoji: string; amount: number; period: 'weekly' | 'monthly'; categories: string[] }) => Promise<void> }) {
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [period, setPeriod] = useState<'weekly' | 'monthly'>('monthly')
  const [cats, setCats] = useState<string[]>([])
  return (
    <Sheet open={open} onClose={onClose} title="Shared budget" full>
      <div className="field">
        <label>Name</label>
        <input className="input" placeholder="Groceries, Home, Eating out…" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="grid-2">
        <div className="field">
          <label>Limit</label>
          <input className="input num" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} />
        </div>
        <div className="field">
          <label>Period</label>
          <Segmented value={period} onChange={setPeriod} options={[{ value: 'weekly', label: 'Week' }, { value: 'monthly', label: 'Month' }]} />
        </div>
      </div>
      <div className="field">
        <label>Categories {cats.length ? `(${cats.length})` : '— all shared expenses'}</label>
        <div className="hstack wrap" style={{ gap: 8 }}>
          {d.categories
            .filter((c) => c.kind === 'expense' && !c.archived)
            .map((c) => (
              <button key={c.id} className={`chip${cats.includes(c.name) ? ' on' : ''}`} style={{ '--c': c.color } as React.CSSProperties} onClick={() => setCats((s) => (s.includes(c.name) ? s.filter((x) => x !== c.name) : [...s, c.name]))}>
                {c.emoji} {c.name}
              </button>
            ))}
        </div>
      </div>
      <button
        className="btn primary block"
        disabled={!parseFloat(amount)}
        onClick={async () => {
          await onSave({ id: crypto.randomUUID(), name: name.trim() || 'Shared budget', emoji: d.categories.find((c) => c.name === cats[0])?.emoji ?? '🎯', amount: parseFloat(amount), period, categories: cats })
          setName('')
          setAmount('')
          setCats([])
          onClose()
        }}
      >
        Create shared budget
      </button>
    </Sheet>
  )
}

function GoalForm({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: (g: { id: string; name: string; emoji: string; target: number; deadline?: string }) => Promise<void> }) {
  const [name, setName] = useState('')
  const [target, setTarget] = useState('')
  const [emoji, setEmoji] = useState('🏝️')
  return (
    <Sheet open={open} onClose={onClose} title="Joint goal">
      <div className="chips mb">
        {['🏝️', '🏠', '🚗', '💍', '👶', '🎓', '🛋️', '✈️'].map((e) => (
          <button key={e} className={`chip${emoji === e ? ' on' : ''}`} style={{ fontSize: 20 }} onClick={() => setEmoji(e)}>
            {e}
          </button>
        ))}
      </div>
      <div className="field">
        <label>Goal</label>
        <input className="input" placeholder="Holiday, new car, wedding…" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="field">
        <label>Target</label>
        <input className="input num" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value.replace(/[^0-9.]/g, ''))} />
      </div>
      <button
        className="btn primary block"
        disabled={!name.trim() || !parseFloat(target)}
        onClick={async () => {
          await onSave({ id: crypto.randomUUID(), name: name.trim(), emoji, target: parseFloat(target) })
          setName('')
          setTarget('')
          onClose()
        }}
      >
        Create goal
      </button>
    </Sheet>
  )
}

function ContribForm({ goal, d, onClose, onSave }: { goal: { id: string; name: string } | null; d: AppData; onClose: () => void; onSave: (amount: number, accountId?: number) => Promise<void> }) {
  const [amount, setAmount] = useState('')
  const [fromAcc, setFromAcc] = useState(true)
  const accId = d.accounts.find((a) => !a.archived)?.id
  return (
    <Sheet open={!!goal} onClose={onClose} title={goal ? `Add to ${goal.name}` : ''}>
      <input autoFocus className="input num" inputMode="decimal" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} style={{ fontSize: 28, fontWeight: 800, height: 62 }} />
      <div className="list mt mb">
        <div className="row">
          <div className="main">
            <div className="title">Also record as a saving in my account</div>
          </div>
          <Toggle on={fromAcc} onChange={setFromAcc} />
        </div>
      </div>
      <button
        className="btn primary block"
        disabled={!parseFloat(amount)}
        onClick={async () => {
          await onSave(parseFloat(amount), fromAcc ? accId : undefined)
          setAmount('')
          onClose()
        }}
      >
        Add money
      </button>
    </Sheet>
  )
}

// ───────── sharing controls (asymmetric) + members ─────────
function SpaceSharing({ space, items, d }: { space: Space; items: SpaceItem[]; d: AppData }) {
  const { toast, pop } = useUI()
  const info = memberInfo(space, items)
  const [s, setS] = useState<Sharing>(space.sharing)
  const [invite, setInvite] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => setS(space.sharing), [space.sharing])
  const save = async (next: Sharing) => {
    setS(next)
    await updateSharing(space, next)
  }
  const preview = useMemo(() => buildShareItems({ ...space, sharing: s }, d, 'Me').filter((i) => i.data.kind === 'tx').length, [space, s, d])
  const others = of(items, 'sharing').filter((x) => x.owner !== space.myUid)
  const isOwner = space.ownerId === space.myUid
  const expenseCats = d.categories.filter((c) => c.kind === 'expense' && !c.archived)

  const Row = ({ title, sub, on, onChange, disabled }: { title: string; sub?: string; on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) => (
    <div className="row" style={{ opacity: disabled ? 0.45 : 1 }}>
      <div className="main">
        <div className="title">{title}</div>
        {sub && <div className="sub">{sub}</div>}
      </div>
      <Toggle on={on} onChange={(v) => !disabled && onChange(v)} />
    </div>
  )

  return (
    <div className="vstack">
      <div className="card glassy">
        <b style={{ fontSize: 17 }}>What I share</b>
        <p className="muted" style={{ margin: '4px 0 0', fontSize: 13.5 }}>
          Only you decide this. Others choose for themselves. {s.paused ? 'Sharing is paused.' : `${preview} of your transactions are shared right now.`}
        </p>
      </div>
      <div className="list">
        <Row title="⏸ Pause my sharing" sub="Hide everything you share until you turn it back on" on={s.paused} onChange={(paused) => save({ ...s, paused })} />
      </div>
      <div className="list">
        <Row title="💸 Expenses" on={s.expenses} onChange={(expenses) => save({ ...s, expenses })} disabled={s.paused} />
        {s.expenses && !s.paused && (
          <div className="row" style={{ display: 'block' }}>
            <div className="sub" style={{ marginBottom: 8 }}>Which categories?</div>
            <div className="chips" style={{ flexWrap: 'wrap' }}>
              <button className={`chip${s.categories === 'all' ? ' on' : ''}`} onClick={() => save({ ...s, categories: 'all' })}>
                All categories
              </button>
              {expenseCats.map((c) => {
                const on = s.categories !== 'all' && s.categories.includes(c.name)
                return (
                  <button
                    key={c.id}
                    className={`chip${on ? ' on' : ''}`}
                    style={{ '--c': c.color } as React.CSSProperties}
                    onClick={() => {
                      const cur = s.categories === 'all' ? [] : s.categories
                      save({ ...s, categories: on ? cur.filter((x) => x !== c.name) : [...cur, c.name] })
                    }}
                  >
                    {c.emoji} {c.name}
                  </button>
                )
              })}
            </div>
          </div>
        )}
        <Row title="💰 Income" on={s.income} onChange={(income) => save({ ...s, income })} disabled={s.paused} />
        <Row title="🐷 Savings, deposits & withdrawals" on={s.savings} onChange={(savings) => save({ ...s, savings })} disabled={s.paused} />
        <Row title="🙈 Hide notes & merchants" sub="Share category and amount only" on={s.details === 'amounts'} onChange={(v) => save({ ...s, details: v ? 'amounts' : 'full' })} disabled={s.paused} />
      </div>
      <div className="list">
        <div className="row" style={{ display: 'block', opacity: s.paused ? 0.45 : 1 }}>
          <div className="title">🏦 Account balances</div>
          <div className="chips" style={{ flexWrap: 'wrap', marginTop: 8 }}>
            {d.accounts
              .filter((a) => !a.archived)
              .map((a) => {
                const on = s.accounts.includes(a.id!)
                return (
                  <button key={a.id} className={`chip${on ? ' on' : ''}`} onClick={() => save({ ...s, accounts: on ? s.accounts.filter((x) => x !== a.id) : [...s.accounts, a.id!] })}>
                    {a.emoji} {a.name}
                  </button>
                )
              })}
          </div>
        </div>
        <div className="row" style={{ display: 'block', opacity: s.paused ? 0.45 : 1 }}>
          <div className="title">Friends ledger</div>
          <div style={{ marginTop: 8 }}>
            <Segmented value={s.ledger} onChange={(ledger) => save({ ...s, ledger })} options={[{ value: 'off', label: 'Off' }, { value: 'totals', label: 'Totals' }, { value: 'full', label: 'Full' }]} />
          </div>
        </div>
        <Row title="🏔️ My saving goals progress" on={s.goals} onChange={(goals) => save({ ...s, goals })} disabled={s.paused} />
        <div className="row" style={{ opacity: s.paused ? 0.45 : 1 }}>
          <div className="main">
            <div className="title">📅 Share transactions from</div>
            <div className="sub">Older history stays private</div>
          </div>
          <input className="input" type="date" style={{ width: 160, height: 40 }} value={s.since} onChange={(e) => e.target.value && save({ ...s, since: e.target.value })} />
        </div>
      </div>

      {others.length > 0 && (
        <>
          <b style={{ fontSize: 17, marginTop: 8 }}>What others share with you</b>
          {others.map((o) => {
            const x = o.data.s
            const flag = (on: boolean, label: string) => (
              <span key={label} className="tag" style={{ '--c': on ? 'var(--green)' : 'var(--text-3)', textTransform: 'none' } as React.CSSProperties}>
                {on ? '✓' : '✕'} {label}
              </span>
            )
            return (
              <div key={o.key} className="card">
                <div className="hstack" style={{ gap: 8, marginBottom: 8 }}>
                  <Dot color={info.get(o.owner)?.color ?? '#888'} /> <b>{info.get(o.owner)?.name}</b>
                  {x.paused && <span className="tag" style={{ '--c': 'var(--orange)' } as React.CSSProperties}>paused</span>}
                </div>
                <div className="hstack wrap" style={{ gap: 6 }}>
                  {flag(x.expenses, x.categories === 'all' ? 'Expenses' : `Expenses (${x.categories.length} categories)`)}
                  {flag(x.income, 'Income')}
                  {flag(x.savings, 'Savings')}
                  {flag(x.details === 'full', 'Notes')}
                  {flag(x.accounts.length > 0, x.accounts.length ? `Balances: ${x.accounts.join(', ')}` : 'Balances')}
                  {flag(x.ledger !== 'off', `Ledger${x.ledger === 'totals' ? ' totals' : ''}`)}
                  {flag(x.goals, 'Goals')}
                </div>
                <div className="muted" style={{ fontSize: 12.5, marginTop: 6 }}>From {new Date(x.since + 'T00:00').toLocaleDateString()}</div>
              </div>
            )
          })}
        </>
      )}

      <b style={{ fontSize: 17, marginTop: 8 }}>Members</b>
      <div className="list">
        {space.members.map((m) => (
          <div key={m.uid} className="row">
            <span style={{ width: 36, height: 36, borderRadius: '50%', background: info.get(m.uid)?.color, color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 800 }}>{info.get(m.uid)?.name[0]}</span>
            <div className="main">
              <div className="title">{info.get(m.uid)?.name}</div>
              <div className="sub">{m.role === 'owner' ? 'Owner' : 'Member'}</div>
            </div>
            {isOwner && m.uid !== space.myUid && (
              <button
                className="btn sm danger"
                onClick={async () => {
                  if (!(await confirmDialog({ title: `Remove ${info.get(m.uid)?.name}?`, text: 'They lose access immediately and a new encryption key is created for everyone else.', ok: 'Remove', danger: true }))) return
                  try {
                    await removeMember(space, m.uid)
                    toast('Member removed · key rotated', '🔐')
                  } catch (e) {
                    toast((e as Error).message, '⚠️')
                  }
                }}
              >
                Remove
              </button>
            )}
          </div>
        ))}
      </div>
      {!space.demo && (
        <button
          className="btn primary block"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            try {
              setInvite(await createInvite(space))
            } catch (e) {
              toast((e as Error).message, '⚠️')
            } finally {
              setBusy(false)
            }
          }}
        >
          {busy ? <Spinner /> : <><Icon name="plus" size={18} /> Invite {space.kind === 'couple' ? 'your partner' : 'someone'}</>}
        </button>
      )}
      <button
        className="btn danger block"
        onClick={async () => {
          if (!(await confirmDialog({ title: 'Leave this space?', text: 'Your shared items are removed from the space. Your own data stays on your phone.', ok: 'Leave', danger: true }))) return
          await leaveSpace(space)
          pop()
        }}
      >
        Leave space
      </button>
      <InviteSheet link={invite} space={space} onClose={() => setInvite(null)} />
    </div>
  )
}

/** One-tap invite from the space header */
function InviteButton({ space }: { space: Space }) {
  const { toast } = useUI()
  const [link, setLink] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <>
      <motion.button
        whileTap={{ scale: 0.9 }}
        className="pill-btn"
        style={{ padding: '0 14px', color: 'var(--accent)' }}
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try {
            setLink(await createInvite(space))
          } catch (e) {
            toast((e as Error).message, '⚠️')
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy ? <Spinner /> : <Icon name="plus" size={18} stroke={2.4} />} Invite
      </motion.button>
      <InviteSheet link={link} space={space} onClose={() => setLink(null)} />
    </>
  )
}

function InviteSheet({ link, space, onClose }: { link: string | null; space: Space; onClose: () => void }) {
  const { toast } = useUI()
  const [qr, setQr] = useState<string | null>(null)
  const message = `Join "${space.name}" on Money Note so we can manage money together 👇\n${link ?? ''}\n\n(Private & end-to-end encrypted. You choose what you share.)`
  useEffect(() => {
    if (!link) return
    import('qrcode').then((Q) => Q.toDataURL(link, { margin: 1, width: 240 }).then(setQr))
  }, [link])
  return (
    <Sheet open={!!link} onClose={onClose} title={`Invite to ${space.name}`}>
      <div className="center">
        <div className="invite-qr">{qr ? <img src={qr} width={200} height={200} alt="Invite QR code" /> : <Spinner />}</div>
        <p className="muted" style={{ fontSize: 14, lineHeight: 1.5, margin: '12px 6px 16px' }}>
          They scan this with their phone camera, or tap the link you send. It works {space.kind === 'couple' ? 'once' : 'for up to 10 people'} for 7 days.
        </p>
        <motion.a whileTap={{ scale: 0.97 }} className="btn block wa-btn" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">
          <span style={{ fontSize: 20 }}>💬</span> Send on WhatsApp
        </motion.a>
        <div className="grid-2 mt">
          <button
            className="btn"
            onClick={async () => {
              await navigator.clipboard.writeText(message)
              toast('Invite copied. Paste it in any chat', '🔗')
            }}
          >
            <Icon name="link" size={18} /> Copy
          </button>
          <button className="btn primary" onClick={() => (navigator.share ? navigator.share({ title: `Join ${space.name} on Money Note`, text: message }).catch(() => {}) : navigator.clipboard.writeText(message).then(() => toast('Invite copied', '🔗')))}>
            <Icon name="share" size={18} /> Share
          </button>
        </div>
      </div>
    </Sheet>
  )
}
