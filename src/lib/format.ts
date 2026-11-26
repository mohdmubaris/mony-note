import type { TxType } from '../types'

import { currencyFromDevice } from './locale'

// until settings load: the currency of the country the device is set to
let currency = currencyFromDevice()
export function setCurrency(c: string) {
  currency = c
}
export function getCurrency() {
  return currency
}

const nf = new Map<string, Intl.NumberFormat>()
function numberFormat(decimals: number) {
  const k = String(decimals)
  if (!nf.has(k)) nf.set(k, new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: decimals }))
  return nf.get(k)!
}

/** 1234.5 → "1,234.5" */
export function num(n: number, decimals = 2) {
  return numberFormat(decimals).format(Math.round(n * 100) / 100)
}

/** 1234.5 → "AED 1,234.5" */
export function money(n: number, opts: { sign?: boolean; cur?: boolean } = {}) {
  const { sign = false, cur = true } = opts
  const s = sign ? (n > 0 ? '+' : n < 0 ? '−' : '') : n < 0 ? '−' : ''
  return `${s}${cur ? currency + ' ' : ''}${num(Math.abs(n))}`
}

/** Compact form for charts: 12,500 → 12.5K */
export function compact(n: number) {
  return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n)
}

export const TYPE_META: Record<TxType, { label: string; sign: 1 | -1 | 0; color: string; emoji: string; hint: string }> = {
  income: { label: 'Income', sign: 1, color: 'var(--green)', emoji: '💰', hint: 'Money you earned' },
  expense: { label: 'Expense', sign: -1, color: 'var(--red)', emoji: '💸', hint: 'Money you spent' },
  deposit: { label: 'Deposit', sign: 1, color: 'var(--teal)', emoji: '📥', hint: 'Money added, not earned' },
  withdrawal: { label: 'Withdrawal', sign: -1, color: 'var(--orange)', emoji: '🏧', hint: 'Cash taken out' },
  saving: { label: 'Saving', sign: -1, color: 'var(--purple)', emoji: '🐷', hint: 'Moved to savings' },
  transfer: { label: 'Transfer', sign: 0, color: 'var(--blue)', emoji: '🔁', hint: 'Between your accounts' },
}

export function dayKey(iso: string) {
  return iso.slice(0, 10)
}

export function todayISO() {
  return toLocalISO(new Date())
}

/** Local ISO without timezone shift: 2026-11-25T18:04 */
export function toLocalISO(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

export function prettyDay(key: string) {
  const d = new Date(key + 'T00:00')
  const today = new Date()
  const y = new Date()
  y.setDate(today.getDate() - 1)
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString()
  if (same(d, today)) return 'Today'
  if (same(d, y)) return 'Yesterday'
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric',
    weekday: 'short',
  })
}

export function prettyTime(iso: string) {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
}

export function monthLabel(d: Date) {
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
}
