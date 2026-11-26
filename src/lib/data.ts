import { db, getSetting, setSetting } from '../db'
import type { Transaction } from '../types'
import { addEvery, } from './finance'
import { dayKey, todayISO } from './format'
import { detectSubscriptions } from './insights'
import { migrateIds } from './syncCore'

const TABLES = ['accounts', 'categories', 'transactions', 'budgets', 'goals', 'planned', 'inbox', 'rules', 'settings', 'widgets', 'people', 'debts', 'investments', 'water'] as const

export function download(name: string, data: string | Blob, type = 'application/json') {
  const blob = typeof data === 'string' ? new Blob([data], { type }) : data
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

/** the full backup file's text (also used for iCloud Drive) */
export async function backupJson(includePhotos = false) {
  const out: Record<string, unknown[]> = {}
  for (const t of TABLES) {
    let rows = await db.table(t).toArray()
    if (t === 'transactions' && !includePhotos) rows = rows.map((r: Transaction) => ({ ...r, photo: undefined }))
    if (t === 'settings') rows = rows.filter((r: { key: string }) => !['pin', 'fx', 'spaceIdentity', 'vaultKey', 'vaultSalt', 'icloudDir', 'icloudAuto', 'session'].includes(r.key))
    out[t] = rows
  }
  return JSON.stringify({ app: 'mony-note', version: 1, exportedAt: new Date().toISOString(), data: out })
}

export async function exportBackup(includePhotos = false) {
  const json = await backupJson(includePhotos)
  download(`mony-note-backup-${dayKey(todayISO())}.json`, json)
  await setSetting('lastBackup', Date.now())
}

/** settings a backup file may never set (this device's sign-in, lock, keys …) */
const RESTORE_SKIP = new Set(['pin', 'session', 'fx', 'vaultKey', 'vaultSalt', 'vault', 'icloudDir', 'icloudAuto', 'permsDone', 'seeded'])

export async function restoreBackup(file: File) {
  if (file.size > 60 * 1024 * 1024) throw new Error('This file is too large to be a Mony Note backup')
  let j: { app?: string; data?: Record<string, unknown> }
  try {
    j = JSON.parse(await file.text())
  } catch {
    throw new Error('This is not a Mony Note backup file')
  }
  if (j?.app !== 'mony-note' || !j.data || typeof j.data !== 'object') throw new Error('This is not a Mony Note backup file')
  const data = j.data
  // only plain records, and never this device's sign-in / lock / keys
  const rowsOf = (t: string) => {
    const rows = (data[t] as unknown[]).filter((r): r is Record<string, unknown> => !!r && typeof r === 'object' && !Array.isArray(r))
    return t === 'settings' ? rows.filter((r) => typeof r.key === 'string' && !RESTORE_SKIP.has(r.key)) : rows
  }
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) {
      if (!Array.isArray(data[t])) continue
      if (t === 'settings') {
        // keep this device's own settings, replace the rest
        const keep = (await db.settings.toArray()).filter((s) => RESTORE_SKIP.has(s.key))
        await db.settings.clear()
        await db.settings.bulkPut([...keep, ...(rowsOf(t) as never[])])
        continue
      }
      await db.table(t).clear()
      await db.table(t).bulkAdd(rowsOf(t))
    }
  })
  // backups made before sync have per-device ids → give them global ids
  await migrateIds(db)
}

export async function exportCSV() {
  const [txs, cats, accs] = await Promise.all([db.transactions.orderBy('date').toArray(), db.categories.toArray(), db.accounts.toArray()])
  const c = new Map(cats.map((x) => [x.id, x.name]))
  const a = new Map(accs.map((x) => [x.id, x.name]))
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const head = ['Date', 'Type', 'Amount', 'Category', 'Account', 'To Account', 'Note', 'Merchant', 'Original Currency', 'Original Amount', 'Source']
  const rows = txs.map((x) =>
    [x.date.replace('T', ' '), x.type, x.amount, c.get(x.categoryId!) ?? '', a.get(x.accountId) ?? '', a.get(x.toAccountId!) ?? '', x.note, x.merchant, x.currency, x.origAmount, x.source]
      .map(esc)
      .join(','),
  )
  download(`mony-note-${dayKey(todayISO())}.csv`, [head.join(','), ...rows].join('\n'), 'text/csv')
}

function parseCSV(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let q = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (q) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') q = false
      else cell += ch
    } else if (ch === '"') q = true
    else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c.trim()))
}

/** Imports a CSV with at least Date + Amount columns (Mony Note export, or most bank statements) */
export async function importCSV(file: File) {
  const rows = parseCSV(await file.text())
  if (rows.length < 2) throw new Error('The file has no rows')
  const head = rows[0].map((h) => h.toLowerCase().trim())
  const col = (...names: string[]) => head.findIndex((h) => names.some((n) => h.includes(n)))
  const iDate = col('date')
  const iAmt = col('amount')
  const iDebit = col('debit', 'withdraw')
  const iCredit = col('credit', 'deposit')
  const iType = col('type')
  const iCat = col('category')
  const iAcc = col('account')
  const iNote = col('note', 'description', 'narration', 'details', 'remarks')
  if (iDate < 0 || (iAmt < 0 && iDebit < 0)) throw new Error('Need at least "Date" and "Amount" (or Debit/Credit) columns')

  const cats = await db.categories.toArray()
  const accs = await db.accounts.toArray()
  const defAcc = accs[0]?.id ?? 1
  let added = 0
  const txs: Transaction[] = []
  for (const r of rows.slice(1)) {
    const d = new Date(r[iDate])
    if (isNaN(d.getTime())) continue
    let amount = iAmt >= 0 ? parseFloat(r[iAmt].replace(/[^0-9.-]/g, '')) : NaN
    let type: Transaction['type'] = 'expense'
    if (iType >= 0 && ['income', 'expense', 'deposit', 'withdrawal', 'saving', 'transfer'].includes(r[iType]?.toLowerCase())) {
      type = r[iType].toLowerCase() as Transaction['type']
    } else if (iDebit >= 0 || iCredit >= 0) {
      const dr = parseFloat((r[iDebit] || '').replace(/[^0-9.]/g, ''))
      const cr = parseFloat((r[iCredit] || '').replace(/[^0-9.]/g, ''))
      if (cr > 0) {
        amount = cr
        type = 'income'
      } else if (dr > 0) amount = dr
    } else if (amount < 0) type = 'expense'
    else if (amount > 0 && iAmt >= 0 && /^\+/.test(r[iAmt])) type = 'income'
    amount = Math.abs(amount)
    if (!amount) continue
    const catName = iCat >= 0 ? r[iCat]?.trim() : ''
    const cat = catName ? cats.find((c) => c.name.toLowerCase() === catName.toLowerCase()) : undefined
    const accName = iAcc >= 0 ? r[iAcc]?.trim() : ''
    const acc = accName ? accs.find((a) => a.name.toLowerCase() === accName.toLowerCase()) : undefined
    const p = (n: number) => String(n).padStart(2, '0')
    txs.push({
      type,
      amount,
      date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`,
      categoryId: cat?.id,
      accountId: acc?.id ?? defAcc,
      note: iNote >= 0 ? r[iNote] : undefined,
      source: 'import',
      createdAt: Date.now(),
    })
    added++
  }
  await db.transactions.bulkAdd(txs)
  return added
}

/** "Clean" = remove all transactions but keep accounts, categories, budgets and settings */
export async function cleanTransactions() {
  await db.transaction('rw', [db.transactions, db.inbox, db.rules], async () => {
    await db.transactions.clear()
    await db.inbox.clear()
    await db.rules.clear()
  })
}

export async function removeAllData() {
  // signed in: also remove the synced copy, or other devices / the next sign-in would bring it back
  await import('./sync').then((s) => (s.stopSync(), s.deleteCloudCopy())).catch(() => {})
  await db.delete()
  localStorage.clear()
  location.reload()
}

/** Adds due planned transactions (auto) and returns reminders for manual ones */
export async function processPlanned() {
  const today = dayKey(todayISO())
  const due = await db.planned.where('next').belowOrEqual(today).toArray()
  const reminders: string[] = []
  for (const p of due) {
    if (!p.active) continue
    let next = p.next
    let guard = 0
    while (next <= today && guard++ < 60) {
      if (p.auto) {
        await db.transactions.add({
          type: p.type,
          amount: p.amount,
          date: `${next}T09:00`,
          categoryId: p.categoryId,
          accountId: p.accountId,
          note: p.note,
          source: 'planned',
          createdAt: Date.now(),
        })
      } else reminders.push(p.note || 'Planned payment')
      next = addEvery(next, p.every)
      if (!p.auto) break
    }
    if (p.auto) await db.planned.update(p.id!, { next })
  }
  return reminders
}

/** Sends a notification 24h before a detected subscription renews (once per renewal) */
export async function checkRenewalAlerts() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return
  const enabled = await getSetting('notifyRenewals', true)
  if (!enabled) return
  const subs = detectSubscriptions(await db.transactions.toArray())
  const sent = await getSetting<string[]>('renewalAlertsSent', [])
  for (const s of subs) {
    const id = `${s.key}:${s.next}`
    if (s.dueInHours > 0 && s.dueInHours <= 24 && !sent.includes(id)) {
      notify('Renewal tomorrow', `${s.name} will charge about ${s.amount.toFixed(2)} tomorrow`)
      sent.push(id)
    }
  }
  await setSetting('renewalAlertsSent', sent.slice(-50))
}

export async function notify(title: string, body: string) {
  try {
    const { isNativeApp, nativeNotify } = await import('./permissions')
    if (isNativeApp()) return await nativeNotify(title, body)
    const reg = await navigator.serviceWorker?.getRegistration()
    if (reg) await reg.showNotification(title, { body, icon: '/icon-192.png', badge: '/icon-192.png' })
    else new Notification(title, { body, icon: '/icon-192.png' })
  } catch {
    /* notifications unavailable */
  }
}
