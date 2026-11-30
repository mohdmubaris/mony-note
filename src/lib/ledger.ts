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

/** the currency of a friend's ledger */
export const curOf = (p?: Pick<Person, 'currency'>) => p?.currency || getCurrency()
/** a friend's amount in my main currency (for totals) */
const inBase = (v: number, p: Person) => toBaseSync(v, curOf(p), getCurrency())

export interface OpenItem {
  debt: Debt
  left: number
}

export interface PersonSummary {
  person: Person
  balance: number
  /** open (not yet repaid) amounts in the direction of the balance, oldest first */
  open: OpenItem[]
  nextDue?: string
  overdue: number
  lastActivity?: string
  count: number
}

export function summarize(person: Person, debts: Debt[]): PersonSummary {
  const list = debts.filter((d) => d.personId === person.id).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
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
    if (amt > 0.0001) into.push({ debt: d, left: amt })
  }
  const owe = theyOwe.reduce((s, x) => s + x.left, 0)
  const owed = iOwe.reduce((s, x) => s + x.left, 0)
  const balance = round(owe - owed)
  const open = balance > 0 ? theyOwe : balance < 0 ? iOwe : []
  const today = dayKey(todayISO())
  const dues = open.filter((o) => o.debt.dueDate).map((o) => o.debt.dueDate!).sort()
  const overdue = round(open.filter((o) => o.debt.dueDate && o.debt.dueDate < today).reduce((s, o) => s + o.left, 0))
  return { person, balance, open, nextDue: dues[0], overdue, lastActivity: list[list.length - 1]?.date, count: list.length }
}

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
  for (const r of rows) {
    if (!r.balance) continue
    const cur = curOf(r.person)
    const t = map.get(cur) ?? { cur, get: 0, give: 0, net: 0, overdueGet: 0, overdueGive: 0 }
    if (r.balance > 0) (t.get += r.balance), (t.overdueGet += r.overdue)
    else (t.give -= r.balance), (t.overdueGive += r.overdue)
    map.set(cur, t)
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
  const get = rows.filter((r) => r.balance > 0).reduce((s, r) => s + inBase(r.balance, r.person), 0)
  const give = rows.filter((r) => r.balance < 0).reduce((s, r) => s - inBase(r.balance, r.person), 0)
  const overdueGet = rows.filter((r) => r.balance > 0).reduce((s, r) => s + inBase(r.overdue, r.person), 0)
  const overdueGive = rows.filter((r) => r.balance < 0).reduce((s, r) => s + inBase(r.overdue, r.person), 0)
  const byCur = totalsByCurrency(rows)
  // more than one currency (or one that is not my main one): show them apart instead of one converted sum
  const mixed = byCur.length > 1 || (byCur.length === 1 && byCur[0].cur !== getCurrency())
  return { rows, get: round(get), give: round(give), net: round(get - give), overdueGet, overdueGive, byCur, mixed }
}

/** Amounts I owe with a due date (used as upcoming bills in Safe-to-Spend) */
export function myDueDebts(people: Person[], debts: Debt[]) {
  const out: { name: string; amount: number; date: string }[] = []
  for (const p of people) {
    const s = summarize(p, debts)
    if (s.balance >= 0) continue
    for (const o of s.open) if (o.debt.dueDate) out.push({ name: `Pay back ${p.name}`, amount: round(inBase(o.left, p)), date: o.debt.dueDate })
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
    const amt = `${curOf(p)} ${num(s.overdue || Math.abs(s.balance))}`
    out.push(s.balance > 0 ? `${p.name} should pay you back ${amt}${s.nextDue < today ? ' (overdue)' : ' today'}` : `Pay back ${p.name} ${amt}${s.nextDue < today ? ' (overdue)' : ' today'}`)
  }
  if (out.length) localStorage.setItem(key, '1')
  return out
}

export function reminderText(s: PersonSummary) {
  const amt = `${curOf(s.person)} ${num(Math.abs(s.balance))}`
  const due = s.nextDue ? ` (due ${new Date(s.nextDue + 'T00:00').toLocaleDateString('en-US', { day: 'numeric', month: 'short' })})` : ''
  return s.balance > 0
    ? `Hi ${s.person.name}, just a friendly reminder about the ${amt}${due} I lent you. No rush if it's difficult — thank you! 😊`
    : `Hi ${s.person.name}, I haven't forgotten the ${amt}${due} I owe you. I'll pay you back soon — thank you for your help! 🙏`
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
  /** balance from my side: + they owe me, − I owe them */
  b: number
  at: number
  /** [yyyy-mm-dd, 'g' = I gave | 'r' = I got, amount, note?, due?] newest first */
  e: [string, 'g' | 'r', number, string?, string?][]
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
    c: curOf(s.person),
    b: s.balance,
    at: Date.now(),
    e: list.map((x) => {
      const row: Statement['e'][number] = [x.date.slice(0, 10), x.kind === 'gave' ? 'g' : 'r', round(x.amount)]
      if (x.note || x.dueDate) row.push((x.note ?? '').slice(0, 60))
      if (x.dueDate) row.push(x.dueDate)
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
  const cur = opts.currency || base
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

export async function settleUp(s: PersonSummary, accountId?: number) {
  const amount = Math.abs(s.balance)
  if (!amount) return
  await saveDebt(
    { personId: s.person.id!, kind: s.balance > 0 ? 'got' : 'gave', amount, date: toLocalISO(new Date()), note: 'Settled up', accountId, createdAt: Date.now() },
    { recordInAccount: accountId != null, personName: s.person.name, currency: s.person.currency },
  )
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
