import { db, getSetting } from '../db'
import type { InboxItem, ParsedMessage, Transaction, TxType } from '../types'
import { toBase } from './fx'
import { getCurrency, toLocalISO } from './format'
import { merchantKey, parseMessage } from './parser'

/**
 * Smart transaction capture.
 * Every source (Android notification listener, iOS Shortcut, email forward, share sheet,
 * clipboard paste) calls `ingest()`. The message is parsed and either:
 *   - placed in the Inbox for the user to pick a category (default "ask" mode), or
 *   - recorded automatically when the app already learned this merchant ("auto" mode).
 */
export async function ingest(raw: string, source: InboxItem['source']): Promise<{ status: 'inbox' | 'saved' | 'ignored'; id?: number }> {
  const parsed = parseMessage(raw)
  if (parsed.amount == null) return { status: 'ignored' }

  // de-duplicate: same text received within 10 minutes (e.g. SMS + notification of the same thing)
  const recent = await db.inbox.where('receivedAt').above(Date.now() - 10 * 60 * 1000).toArray()
  if (recent.some((r) => r.raw.trim() === raw.trim())) return { status: 'ignored' }
  return addToInbox(raw, source, parsed)
}

/** puts an already-parsed message in the Inbox (or records it at once in "auto" mode for known merchants) */
export async function addToInbox(raw: string, source: InboxItem['source'], parsed: ParsedMessage, receivedAt = Date.now()): Promise<{ status: 'inbox' | 'saved'; id?: number }> {
  const mode = await getSetting<'ask' | 'auto'>('captureMode', 'ask')
  const rule = parsed.merchant ? await db.rules.where('keyword').equals(merchantKey(parsed.merchant)).first() : undefined

  const item: InboxItem = { raw, source, receivedAt, parsed, status: 'pending' }
  const id = await db.inbox.add(item)

  if (mode === 'auto' && rule && parsed.type && (await saveFromInbox(id!, { categoryId: rule.categoryId, type: rule.type }))) return { status: 'saved', id }
  return { status: 'inbox', id }
}

/** false once the free entries are used up (new entries need Pro; the message waits in the inbox) */
export async function canAddNow() {
  const { currentPlan, canAddEntries } = await import('./plan')
  return canAddEntries(await currentPlan())
}

export async function findAccountForMask(mask?: string) {
  const all = await db.accounts.toArray()
  if (mask) {
    const m = all.find((a) => a.mask && a.mask.slice(-4) === mask.slice(-4))
    if (m) return m.id!
  }
  return (all.find((a) => a.kind === 'bank') ?? all[0])?.id ?? 1
}

export async function saveFromInbox(
  id: number,
  over: { categoryId?: number; type?: TxType; accountId?: number; note?: string; amount?: number; date?: string } = {},
) {
  const item = await db.inbox.get(id)
  if (!item) return false
  if (!(await canAddNow())) return false
  const p = item.parsed
  const base = await getSetting('currency', getCurrency())
  const type = over.type ?? p.type ?? 'expense'
  let amount = over.amount ?? p.amount ?? 0
  const tx: Transaction = {
    type,
    amount,
    date: over.date ?? toLocalISO(new Date(item.receivedAt)),
    categoryId: over.categoryId,
    accountId: over.accountId ?? (await findAccountForMask(p.mask)),
    merchant: p.merchant,
    note: over.note ?? p.merchant,
    source: item.source === 'paste' ? 'share' : item.source,
    createdAt: Date.now(),
  }
  if (over.amount == null && p.currency && p.currency !== base) {
    const conv = await toBase(amount, p.currency, base)
    if (conv) {
      tx.currency = p.currency
      tx.origAmount = amount
      tx.fxRate = conv.rate
      tx.amount = amount = conv.amount
    }
  }
  await db.transaction('rw', [db.transactions, db.inbox, db.rules], async () => {
    await db.transactions.add(tx)
    await db.inbox.update(id, { status: 'saved' })
    if (tx.merchant && tx.categoryId != null) await learn(tx.merchant, tx.categoryId, type)
  })
  return tx
  return true
}

/** Remember merchant → category so next time it's picked automatically */
export async function learn(merchant: string, categoryId: number, type: TxType) {
  const keyword = merchantKey(merchant)
  if (!keyword) return
  const r = await db.rules.where('keyword').equals(keyword).first()
  if (r) await db.rules.update(r.id!, { categoryId, type, hits: r.hits + 1 })
  else await db.rules.add({ keyword, categoryId, type, hits: 1 })
}

export async function suggestCategory(merchant?: string) {
  if (!merchant) return undefined
  return (await db.rules.where('keyword').equals(merchantKey(merchant)).first())?.categoryId
}

/**
 * Handles text arriving from outside the app:
 *  - PWA share target / deep link:  /?capture=<text>   or  /?text=<text>
 *  - iOS Shortcut automation:       mony-note://capture?text=<message>
 */
/**
 * A per-device secret for the iPhone Shortcut link. Only links that carry it may record a transaction
 * straight away (with &cat=); any other link — e.g. one someone sent you — only lands in the Inbox,
 * so nobody can add transactions to your book by making you open a link.
 */
export async function captureKey(): Promise<string> {
  // kept in settings, so it syncs to every device signed in to the same account
  let k = await getSetting<string | null>('captureKey', null)
  if (!k) {
    k = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')
    await db.settings.put({ key: 'captureKey', value: k })
  }
  return k
}

/** a bank message + the category the person chose (iPhone "Save bank message" action, Shortcut links) */
export async function ingestWithCategory(text: string, source: InboxItem['source'], category?: string | null) {
  const r = await ingest(text.slice(0, 2000), source)
  const cat = category?.trim().toLowerCase()
  if (cat && r.status === 'inbox' && r.id) {
    const item = await db.inbox.get(r.id)
    const kind = item?.parsed.type === 'income' || item?.parsed.type === 'deposit' ? 'income' : 'expense'
    const c = (await db.categories.toArray()).find((x) => !x.archived && x.kind === kind && x.name.toLowerCase() === cat)
    if (c && (await saveFromInbox(r.id, { categoryId: c.id }))) return 'saved' as const
  }
  return r.status
}

export async function ingestFromUrl(): Promise<boolean> {
  const u = new URL(location.href)
  const text = u.searchParams.get('capture') || u.searchParams.get('text') || u.searchParams.get('body')
  if (!text) return false
  const src = (u.searchParams.get('source') as InboxItem['source']) || 'share'
  // iPhone Shortcut with a "Choose from Menu" step sends the chosen category: &cat=Food
  const cat = u.searchParams.get('cat')?.trim().toLowerCase()
  const given = u.searchParams.get('k')
  // use the link up right away (before any await), so it can never be added twice
  for (const k of ['cat', 'capture', 'text', 'body', 'title', 'source', 'k']) u.searchParams.delete(k)
  history.replaceState(null, '', u.pathname + (u.search || '') + u.hash)
  const mine = await getSetting<string | null>('captureKey', null)
  const trusted = !!given && !!mine && given === mine
  if (text.length > 2000) return false
  // only a link carrying your private key may save straight away; others wait in the Inbox
  await ingestWithCategory(text, src, trusted ? cat : null)
  return true
}
