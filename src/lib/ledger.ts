/**
 * Friends ledger: who owes whom.
 * balance > 0 → the friend owes me · balance < 0 → I owe the friend.
 * Repayments are matched to the oldest open amounts first (FIFO), so due dates and
 * overdue amounts stay correct even with many partial payments.
 */
import { db } from '../db'
import type { Debt, Person } from '../types'
import { dayKey, getCurrency, num, todayISO, toLocalISO } from './format'
import { toBaseSync } from './fx'

/** a friend's default currency (for new entries; older entries without their own currency use it) */
export const curOf = (p?: Pick<Person, 'currency'>) => p?.currency || getCurrency()
/** the currency of one entry */
export const debtCur = (d: Pick<Debt, 'currency'>, p?: Pick<Person, 'currency'>) => d.currency || curOf(p)
const inBase = (v: number, cur: string) => toBaseSync(v, cur, getCurrency())

export interface OpenItem {
  debt: Debt
  left: number
  cur: string
}

/** the balance with a friend in ONE currency (currencies are never mixed or converted) */
export interface CurBalance {
  cur: string
  /** + they owe me · − I owe them */
  balance: number
  open: OpenItem[]
  nextDue?: string
  overdue: number
}

export interface PersonSummary {
  person: Person
  /** one line per currency with an open balance (the friend's own currency first) */
  byCur: CurBalance[]
  /** the only currency in use, or the friend's currency; with several currencies, `balance` is an
   *  estimate in it (for sorting and direction only — show `byCur` to people) */
  cur: string
  balance: number
  /** open (not yet repaid) amounts, oldest first, all currencies */
  open: OpenItem[]
  nextDue?: string
  /** overdue, in `cur` (estimate when there are several currencies) */
  overdue: number
  lastActivity?: string
  count: number
}

function fifo(list: Debt[], cur: string): CurBalance {
  // two FIFO queues: what they owe me (from "gave") and what I owe them (from "got")
  const theyOwe: OpenItem[] = []
  const iOwe: OpenItem[] = []
  for (const d of list) {
    let amt = d.amount
    const [against, into] = d.kind === 'gave' ? [iOwe, theyOwe] : [theyOwe, iOwe]
    while (amt > 0.0001 && against.length) {
      const head = against[0]
      const use = Math.min(head.left, amt)
      head.left -= use
      amt -= use
      if (head.left <= 0.0001) against.shift()
    }
    if (amt > 0.0001) into.push({ debt: d, left: amt, cur })
  }
  const owe = theyOwe.reduce((s, x) => s + x.left, 0)
  const owed = iOwe.reduce((s, x) => s + x.left, 0)
  const balance = round(owe - owed)
  const open = balance > 0 ? theyOwe : balance < 0 ? iOwe : []
  const today = dayKey(todayISO())
  const dues = open.filter((o) => o.debt.dueDate).map((o) => o.debt.dueDate!).sort()
  const overdue = round(open.filter((o) => o.debt.dueDate && o.debt.dueDate < today).reduce((s, o) => s + o.left, 0))
  return { cur, balance, open, nextDue: dues[0], overdue }
}

export function summarize(person: Person, debts: Debt[]): PersonSummary {
  const list = debts.filter((d) => d.personId === person.id).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
  const main = curOf(person)
  const groups = new Map<string, Debt[]>()
  for (const d of list) {
    const c = debtCur(d, person)
    if (!groups.has(c)) groups.set(c, [])
    groups.get(c)!.push(d)
  }
  const all = [...groups.entries()].map(([c, l]) => fifo(l, c))
  const byCur = all.filter((b) => b.balance !== 0).sort((a, b) => Number(b.cur === main) - Number(a.cur === main) || Math.abs(inBase(b.balance, b.cur)) - Math.abs(inBase(a.balance, a.cur)))
  // one currency: exact. Several: an estimate in the friend's currency, only for sorting and direction
  const cur = byCur.length === 1 ? byCur[0].cur : groups.size === 1 ? [...groups.keys()][0] : main
  const toCur = (v: number, c: string) => (c === cur ? v : toBaseSync(v, c, cur))
  const balance = round(byCur.reduce((s, b) => s + toCur(b.balance, b.cur), 0))
  const overdue = round(byCur.reduce((s, b) => s + toCur(b.overdue, b.cur), 0))
  const open = byCur.flatMap((b) => b.open).sort((a, b) => a.debt.date.localeCompare(b.debt.date))
  const nextDue = byCur.map((b) => b.nextDue).filter(Boolean).sort()[0]
  return { person, byCur, cur, balance, open, nextDue, overdue, lastActivity: list[list.length - 1]?.date, count: list.length }
}

/** "AED 20,170" / "INR 26,000" lines with a friend, by direction */
export const owesText = (s: PersonSummary, sign: 1 | -1, decimals = 2) =>
  s.byCur
    .filter((b) => b.balance * sign > 0)
    .map((b) => `${b.cur} ${num(Math.abs(b.balance), decimals)}`)
    .join(' + ')

/** What I get / give in ONE currency (amounts are never mixed across currencies) */
export interface CurTotal {
  cur: string
  get: number
  give: number
  net: number
  overdueGet: number
  overdueGive: number
}

/** One line per currency, my main currency first, then the biggest amounts */
export function totalsByCurrency(rows: PersonSummary[]): CurTotal[] {
  const map = new Map<string, CurTotal>()
  for (const r of rows)
    for (const b of r.byCur) {
      const t = map.get(b.cur) ?? { cur: b.cur, get: 0, give: 0, net: 0, overdueGet: 0, overdueGive: 0 }
      if (b.balance > 0) (t.get += b.balance), (t.overdueGet += b.overdue)
      else (t.give -= b.balance), (t.overdueGive += b.overdue)
      map.set(b.cur, t)
    }
  const base = getCurrency()
  return [...map.values()]
    .map((t) => ({ cur: t.cur, get: round(t.get), give: round(t.give), net: round(t.get - t.give), overdueGet: round(t.overdueGet), overdueGive: round(t.overdueGive) }))
    .sort((a, b) => Number(b.cur === base) - Number(a.cur === base) || b.get + b.give - (a.get + a.give))
}
/** "AED 1,628 · INR 10,000" */
export const curText = (list: { cur: string; v: number }[], decimals = 2) => list.filter((x) => x.v > 0).map((x) => `${x.cur} ${num(x.v, decimals)}`).join(' · ')

export function summarizeAll(people: Person[], debts: Debt[]) {
  const rows = people.filter((p) => !p.archived).map((p) => summarize(p, debts))
  // friends can use different currencies → totals in my main currency
  const parts = rows.flatMap((r) => r.byCur)
  const get = parts.filter((b) => b.balance > 0).reduce((s, b) => s + inBase(b.balance, b.cur), 0)
  const give = parts.filter((b) => b.balance < 0).reduce((s, b) => s - inBase(b.balance, b.cur), 0)
  const overdueGet = parts.filter((b) => b.balance > 0).reduce((s, b) => s + inBase(b.overdue, b.cur), 0)
  const overdueGive = parts.filter((b) => b.balance < 0).reduce((s, b) => s + inBase(b.overdue, b.cur), 0)
  const byCur = totalsByCurrency(rows)
  // more than one currency (or one that is not my main one): show them apart instead of one converted sum
  const mixed = byCur.length > 1 || (byCur.length === 1 && byCur[0].cur !== getCurrency())
  return { rows, get: round(get), give: round(give), net: round(get - give), overdueGet, overdueGive, byCur, mixed }
}

/** Amounts I owe with a due date (used as upcoming bills in Safe-to-Spend) */
export function myDueDebts(people: Person[], debts: Debt[]) {
  const out: { name: string; amount: number; date: string }[] = []
  for (const p of people) {
    for (const b of summarize(p, debts).byCur) {
      if (b.balance >= 0) continue
      for (const o of b.open) if (o.debt.dueDate) out.push({ name: `Pay back ${p.name}`, amount: round(inBase(o.left, o.cur)), date: o.debt.dueDate })
    }
  }
  return out
}

const round = (n: number) => Math.round(n * 100) / 100

/** Due-today / overdue reminders, at most once per day */
export function dueReminders(people: Person[], debts: Debt[]) {
  const key = 'ledger-reminded-' + dayKey(todayISO())
  if (localStorage.getItem(key)) return []
  const today = dayKey(todayISO())
  const out: string[] = []
  for (const p of people) {
    if (p.archived) continue
    const s = summarize(p, debts)
    if (!s.balance || !s.nextDue || s.nextDue > today) continue
    const amt = s.byCur.length > 1 ? owesText(s, s.balance > 0 ? 1 : -1) : `${s.cur} ${num(s.overdue || Math.abs(s.balance))}`
    out.push(s.balance > 0 ? `${p.name} should pay you back ${amt}${s.nextDue < today ? ' (overdue)' : ' today'}` : `Pay back ${p.name} ${amt}${s.nextDue < today ? ' (overdue)' : ' today'}`)
  }
  if (out.length) localStorage.setItem(key, '1')
  return out
}

export function reminderText(s: PersonSummary) {
  const due = s.nextDue ? ` (due ${new Date(s.nextDue + 'T00:00').toLocaleDateString('en-US', { day: 'numeric', month: 'short' })})` : ''
  const lent = owesText(s, 1)
  const owe = owesText(s, -1)
  // both directions in different currencies: say both
  if (lent && owe) return `Hi ${s.person.name}, a quick update on our money: you owe me ${lent}, and I owe you ${owe}${due}. Thank you! 🙏`
  return lent
    ? `Hi ${s.person.name}, just a friendly reminder about the ${lent}${due} I lent you. No rush if it's difficult — thank you! 😊`
    : `Hi ${s.person.name}, I haven't forgotten the ${owe}${due} I owe you. I'll pay you back soon — thank you for your help! 🙏`
}

// ───────── shareable history ("statement") link ─────────
/**
 * The friend's statement travels INSIDE the link, after "#": that part of a link is never sent to
 * any server, so nothing is uploaded. Anyone with the link can read it — like a screenshot.
 */
export interface Statement {
  v: 1
  /** from (me) · to (friend) */
  f: string
  t: string
  c: string
  /** balance from my side: + they owe me, − I owe them (in `c`) */
  b: number
  /** several currencies: the balance in each (then `b`/`c` are the first one) */
  bs?: [string, number][]
  at: number
  /** [yyyy-mm-dd, 'g' = I gave | 'r' = I got, amount, note?, due?, currency?] newest first (currency only when not `c`) */
  e: [string, 'g' | 'r', number, string?, string?, string?][]
}

const b64url = (u: Uint8Array) => {
  let s = ''
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000))
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

/** inside the phone / Windows apps the page runs on "localhost" — shared links always use the real website */
export const siteUrl = () => (location.protocol.startsWith('http') && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) ? location.origin : PUBLIC_SITE)
export const PUBLIC_SITE = (import.meta.env.VITE_PUBLIC_URL as string | undefined)?.replace(/\/$/, '') || 'https://mony-note.web.app'

export async function statementLink(s: PersonSummary, debts: Debt[], myName: string) {
  const list = debts
    .filter((x) => x.personId === s.person.id)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
    .slice(0, 40)
  const st: Statement = {
    v: 1,
    f: (myName || 'Your friend').slice(0, 40),
    t: s.person.name.slice(0, 40),
    c: s.byCur[0]?.cur ?? s.cur,
    b: s.byCur[0]?.balance ?? 0,
    ...(s.byCur.length > 1 ? { bs: s.byCur.map((b) => [b.cur, b.balance] as [string, number]) } : {}),
    at: Date.now(),
    e: list.map((x) => {
      const row: Statement['e'][number] = [x.date.slice(0, 10), x.kind === 'gave' ? 'g' : 'r', round(x.amount)]
      const c = debtCur(x, s.person)
      const other = c !== (s.byCur[0]?.cur ?? s.cur) ? c : undefined
      if (x.note || x.dueDate || other) row.push((x.note ?? '').slice(0, 60))
      if (x.dueDate || other) row.push(x.dueDate ?? '')
      if (other) row.push(other)
      return row
    }),
  }
  const gz = new Uint8Array(await new Response(new Blob([JSON.stringify(st)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer())
  return `${PUBLIC_SITE}/#st=${b64url(gz)}`
}

export async function readStatement(hash: string): Promise<Statement | null> {
  try {
    const raw = hash.replace(/^#?st=/, '')
    const text = await new Response(new Blob([unb64url(raw) as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
    const st = JSON.parse(text) as Statement
    return st?.v === 1 && Array.isArray(st.e) ? st : null
  } catch {
    return null
  }
}

/** Opens WhatsApp (if a phone number is saved) or the share sheet, with a polite message + the history link */
export async function sendReminder(s: PersonSummary, history?: { debts: Debt[]; myName: string }) {
  let text = s.balance === 0 ? `Hi ${s.person.name}, here's our money history — we're all settled up 🤝` : reminderText(s)
  const phone = s.person.phone?.replace(/[^\d]/g, '')
  const el = (window as unknown as { electron?: { openExternal: (u: string) => void } }).electron
  const native = !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
  // browsers only allow a new window straight from the tap — open it now, fill in the address when the link is ready
  const tab = phone && phone.length >= 7 && !el && !native ? window.open('', '_blank') : null
  if (history) text += `\n\n📄 Our history: ${await statementLink(s, history.debts, history.myName)}`
  if (phone && phone.length >= 7) {
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
    if (el) el.openExternal(url)
    // in the iPhone / Android app, leaving the page hands the link to the system → WhatsApp opens
    else if (native) window.location.href = url
    else if (tab) tab.location.href = url
    else window.location.href = url
    return 'whatsapp'
  }
  tab?.close()
  if (navigator.share) {
    await navigator.share({ text }).catch(() => {})
    return 'share'
  }
  await navigator.clipboard.writeText(text)
  return 'copied'
}

// ───────── writes (keep the optional wallet transaction in sync) ─────────
export async function saveDebt(d: Debt, opts: { recordInAccount: boolean; personName: string; currency?: string }) {
  const base = getCurrency()
  const cur = d.currency || opts.currency || base
  return db.transaction('rw', [db.debts, db.transactions], async () => {
    const id = d.id ?? (await db.debts.add({ ...d }))
    let txId = d.txId
    if (opts.recordInAccount && d.accountId != null) {
      const tx = {
        type: d.kind === 'gave' ? ('withdrawal' as const) : ('deposit' as const),
        // the wallet transaction is always in my main currency
        amount: cur === base ? d.amount : toBaseSync(d.amount, cur, base),
        ...(cur === base ? {} : { currency: cur, origAmount: d.amount, fxRate: toBaseSync(d.amount, cur, base) / d.amount }),
        date: d.date,
        accountId: d.accountId,
        note: d.kind === 'gave' ? `To ${opts.personName}${d.note ? ' · ' + d.note : ''}` : `From ${opts.personName}${d.note ? ' · ' + d.note : ''}`,
        source: 'manual' as const,
        debtId: id,
        createdAt: Date.now(),
      }
      if (txId && (await db.transactions.get(txId))) await db.transactions.update(txId, tx)
      else txId = await db.transactions.add(tx)
    } else if (txId) {
      await db.transactions.delete(txId)
      txId = undefined
    }
    await db.debts.put({ ...d, id, txId })
    return id
  })
}

export async function deleteDebt(d: Debt) {
  await db.transaction('rw', [db.debts, db.transactions], async () => {
    if (d.txId) await db.transactions.delete(d.txId)
    await db.debts.delete(d.id!)
  })
}

/** settle every currency with this friend (one entry per currency) */
export async function settleUp(s: PersonSummary, accountId?: number) {
  for (const b of s.byCur) {
    const amount = Math.abs(b.balance)
    if (!amount) continue
    await saveDebt(
      { personId: s.person.id!, kind: b.balance > 0 ? 'got' : 'gave', amount, currency: b.cur, date: toLocalISO(new Date()), note: 'Settled up', accountId, createdAt: Date.now() },
      { recordInAccount: accountId != null, personName: s.person.name, currency: b.cur },
    )
  }
}

/** Older entries have no currency of their own and follow the friend's. Before the friend's
 *  currency changes, write the old one onto them so their amounts keep their meaning. */
export async function pinDebtCurrencies(personId: number, cur: string) {
  await db.debts
    .where('personId')
    .equals(personId)
    .filter((x) => !x.currency)
    .modify({ currency: cur })
}

export const PERSON_COLORS = ['#0A84FF', '#30D158', '#FF9F0A', '#BF5AF2', '#FF375F', '#64D2FF', '#5E5CE6', '#FF6B35', '#32ADE6', '#AC8E68']
export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join('')
}
