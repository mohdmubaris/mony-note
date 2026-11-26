import { db, getSetting } from '../db'
import type { InboxItem, Transaction, TxType } from '../types'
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

  const mode = await getSetting<'ask' | 'auto'>('captureMode', 'ask')
  const rule = parsed.merchant ? await db.rules.where('keyword').equals(merchantKey(parsed.merchant)).first() : undefined

  const item: InboxItem = { raw, source, receivedAt: Date.now(), parsed, status: 'pending' }
  const id = await db.inbox.add(item)

  if (mode === 'auto' && rule && parsed.type) {
    await saveFromInbox(id!, { categoryId: rule.categoryId, type: rule.type })
    return { status: 'saved', id }
  }
  return { status: 'inbox', id }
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
  if (!item) return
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
export async function ingestFromUrl(): Promise<boolean> {
  const u = new URL(location.href)
  const text = u.searchParams.get('capture') || u.searchParams.get('text') || u.searchParams.get('body')
  if (!text) return false
  const src = (u.searchParams.get('source') as InboxItem['source']) || 'share'
  await ingest(text, src)
  u.searchParams.delete('capture')
  u.searchParams.delete('text')
  u.searchParams.delete('body')
  u.searchParams.delete('title')
  u.searchParams.delete('source')
  history.replaceState(null, '', u.pathname + (u.search || '') + u.hash)
  return true
}
