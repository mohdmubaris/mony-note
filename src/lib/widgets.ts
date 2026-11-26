/**
 * Widget engine.
 * computeWidget() turns a WidgetDef + app data into plain display data (WidgetData).
 * The same JSON is rendered in-app and written to a snapshot that the native
 * iOS (WidgetKit), Android (AppWidget) and desktop widgets read.
 */
import type { AppData } from '../store'
import type { Transaction, WidgetConfig, WidgetDef, WidgetSize, WidgetType } from '../types'
import { budgetSpent, inRange, budgetRange, periodRange, recommendedDaily, signedAmount, totals } from './finance'
import { dayKey, getCurrency, todayISO, TYPE_META } from './format'
import { accountBalance, detectSubscriptions, goalSaved, safeToSpend } from './insights'
import { myDueDebts, summarizeAll } from './ledger'

export interface WidgetData {
  title: string
  icon: string
  value?: number
  valueText?: string
  sign?: boolean
  sub?: string
  progress?: number
  tone?: 'good' | 'warn' | 'bad'
  rows?: { emoji: string; label: string; value: number; signed?: boolean; color?: string }[]
  bars?: { label: string; v: number; hi?: boolean }[]
  split?: { label: string; v: number; color: string }[]
  actions?: { emoji: string; label: string; href: string; color: string }[]
  empty?: string
}

export interface WidgetKind {
  type: WidgetType
  name: string
  emoji: string
  desc: string
  sizes: WidgetSize[]
  options: ('account' | 'period' | 'budget' | 'goal')[]
  defaultColor: string
}

export const WIDGET_KINDS: WidgetKind[] = [
  { type: 'safe', name: 'Safe to Spend', emoji: '💚', desc: 'Your guilt-free amount for today', sizes: ['small', 'medium'], options: [], defaultColor: '#30D158' },
  { type: 'balance', name: 'Balance', emoji: '👛', desc: 'Total or one account', sizes: ['small', 'medium'], options: ['account'], defaultColor: '#0A84FF' },
  { type: 'today', name: 'Spent Today', emoji: '💸', desc: "Today's spending at a glance", sizes: ['small', 'medium'], options: ['account'], defaultColor: '#FF453A' },
  { type: 'month', name: 'Income vs Expense', emoji: '⚖️', desc: 'Money in and out for a period', sizes: ['small', 'medium', 'large'], options: ['period', 'account'], defaultColor: '#5E5CE6' },
  { type: 'budget', name: 'Budget', emoji: '🎯', desc: 'Progress of a budget', sizes: ['small', 'medium'], options: ['budget'], defaultColor: '#FF9F0A' },
  { type: 'goal', name: 'Saving Goal', emoji: '🏔️', desc: 'How close you are to a goal', sizes: ['small', 'medium'], options: ['goal'], defaultColor: '#BF5AF2' },
  { type: 'quickadd', name: 'Quick Add', emoji: '⚡', desc: 'One-tap buttons to record money', sizes: ['small', 'medium'], options: [], defaultColor: '#FF2D55' },
  { type: 'recent', name: 'Recent Activity', emoji: '🧾', desc: 'Your latest transactions', sizes: ['medium', 'large'], options: ['account'], defaultColor: '#64D2FF' },
  { type: 'categories', name: 'Top Categories', emoji: '🍩', desc: 'Where your money goes', sizes: ['small', 'medium', 'large'], options: ['period', 'account'], defaultColor: '#FF9F0A' },
  { type: 'bills', name: 'Upcoming Bills', emoji: '🗓️', desc: 'Planned payments & subscriptions', sizes: ['medium', 'large'], options: [], defaultColor: '#FF375F' },
  { type: 'week', name: 'This Week', emoji: '📊', desc: 'Daily spending, last 7 days', sizes: ['medium', 'large'], options: ['account'], defaultColor: '#30B0C7' },
  { type: 'inbox', name: 'Capture Inbox', emoji: '📥', desc: 'Bank messages waiting for you', sizes: ['small'], options: [], defaultColor: '#0A84FF' },
  { type: 'networth', name: 'All Accounts', emoji: '🏦', desc: 'Every wallet, bank and savings', sizes: ['medium', 'large'], options: [], defaultColor: '#5E5CE6' },
  { type: 'ledger', name: 'Friends Ledger', emoji: '🤝', desc: 'What friends owe you & what you owe', sizes: ['small', 'medium', 'large'], options: [], defaultColor: '#30B0C7' },
  { type: 'streak', name: 'Tracking Streak', emoji: '🔥', desc: 'Days in a row you recorded money', sizes: ['small'], options: [], defaultColor: '#FF9F0A' },
]
export const kindOf = (t: WidgetType) => WIDGET_KINDS.find((k) => k.type === t)!

export function defaultConfig(t: WidgetType): WidgetConfig {
  return { bg: 'gradient', color: kindOf(t).defaultColor, period: 'month' }
}

const PERIOD_LABEL = { today: 'Today', week: 'This week', month: 'This month', year: 'This year' }

function rangeFor(p: WidgetConfig['period'] = 'month'): [Date, Date] {
  if (p === 'today') {
    const s = new Date()
    s.setHours(0, 0, 0, 0)
    return [s, new Date(s.getTime() + 86400000)]
  }
  return periodRange(p === 'week' ? 'weekly' : p === 'year' ? 'yearly' : 'monthly')
}

function scoped(d: AppData, accountId?: number): Transaction[] {
  return accountId == null ? d.txs : d.txs.filter((x) => x.accountId === accountId || x.toAccountId === accountId)
}

export function computeWidget(w: WidgetDef, d: AppData): WidgetData {
  const c = w.config
  const k = kindOf(w.type)
  const acc = c.accountId != null ? d.accMap.get(c.accountId) : undefined
  const title = w.title || k.name
  const txs = scoped(d, c.accountId)
  const today = dayKey(todayISO())

  switch (w.type) {
    case 'safe': {
      const s = safeToSpend(d.accounts, d.txs, d.planned, d.goals, detectSubscriptions(d.txs), myDueDebts(d.people, d.debts), d.settings.safePlan as never)
      return {
        title,
        icon: '💚',
        value: Math.max(0, s.leftToday),
        sub: `of ${fmt(s.perDay)}/day · ${s.daysLeft}d left`,
        progress: s.perDay ? Math.max(0, s.leftToday) / s.perDay : 0,
        tone: s.status === 'good' ? 'good' : s.status === 'tight' ? 'warn' : 'bad',
      }
    }
    case 'balance': {
      const list = acc ? [acc] : d.accounts.filter((a) => !a.archived)
      const v = list.reduce((s, a) => s + accountBalance(a, d.txs), 0)
      const m = totals(d.txs.filter((x) => x.date.slice(0, 7) === today.slice(0, 7) && (!acc || x.accountId === acc.id || x.toAccountId === acc.id)), acc?.id)
      return { title: acc ? acc.name : title, icon: acc?.emoji ?? '👛', value: v, sub: `${m.balance >= 0 ? '+' : '−'}${fmt(Math.abs(m.balance))} this month`, tone: v < 0 ? 'bad' : 'good' }
    }
    case 'today': {
      const list = txs.filter((x) => x.type === 'expense' && dayKey(x.date) === today)
      const v = list.reduce((s, x) => s + x.amount, 0)
      const avg = txs.filter((x) => x.type === 'expense' && Date.now() - new Date(x.date).getTime() < 30 * 86400000).reduce((s, x) => s + x.amount, 0) / 30
      return {
        title,
        icon: '💸',
        value: v,
        sub: `${list.length} item${list.length === 1 ? '' : 's'} · avg ${fmt(avg)}/day`,
        progress: avg ? Math.min(1, v / (avg * 1.5)) : 0,
        tone: v > avg * 1.2 ? 'bad' : v > avg * 0.8 ? 'warn' : 'good',
        rows: list.slice(0, 3).map((x) => ({ emoji: emojiOf(x, d), label: x.note || d.catMap.get(x.categoryId!)?.name || 'Expense', value: -x.amount, signed: true })),
      }
    }
    case 'month': {
      const r = rangeFor(c.period)
      const t = totals(txs.filter((x) => inRange(x.date, r)), c.accountId)
      const inn = t.income + t.deposit
      const out = t.expense + t.withdrawal + t.saving
      return {
        title: w.title || PERIOD_LABEL[c.period ?? 'month'],
        icon: '⚖️',
        value: inn - out,
        sign: true,
        sub: acc ? acc.name : 'All accounts',
        tone: inn - out >= 0 ? 'good' : 'bad',
        split: [
          { label: 'In', v: inn, color: '#30D158' },
          { label: 'Out', v: out, color: '#FF453A' },
        ],
        rows: [
          { emoji: '💰', label: 'Income', value: t.income },
          { emoji: '💸', label: 'Expenses', value: -t.expense, signed: true },
          { emoji: '🐷', label: 'Saved', value: t.saving },
          { emoji: '🏧', label: 'Withdrawals', value: -t.withdrawal, signed: true },
        ],
        bars: weekBars(txs, 'expense'),
      }
    }
    case 'budget': {
      const b = d.budgets.find((x) => x.id === c.budgetId) ?? d.budgets[0]
      if (!b) return { title, icon: '🎯', empty: 'Create a budget first' }
      const r = budgetRange(b)
      const spent = budgetSpent(b, d.txs, r)
      const left = b.amount - spent
      return {
        title: w.title || b.name,
        icon: b.emoji,
        value: left,
        sub: `${left < 0 ? 'over' : 'left'} · ${fmt(recommendedDaily(left, r))}/day`,
        progress: b.amount ? spent / b.amount : 0,
        tone: spent > b.amount ? 'bad' : spent > b.amount * 0.8 ? 'warn' : 'good',
        rows: [
          { emoji: '💸', label: 'Spent', value: spent },
          { emoji: '🎯', label: 'Budget', value: b.amount },
        ],
      }
    }
    case 'goal': {
      const g = d.goals.find((x) => x.id === c.goalId) ?? d.goals.find((x) => !x.done)
      if (!g) return { title, icon: '🏔️', empty: 'Create a saving goal first' }
      const saved = goalSaved(g, d.txs)
      return {
        title: w.title || g.name,
        icon: g.emoji,
        value: saved,
        sub: `of ${fmt(g.target)}${g.deadline ? ' · by ' + new Date(g.deadline).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : ''}`,
        progress: g.target ? saved / g.target : 0,
        tone: 'good',
      }
    }
    case 'quickadd':
      return {
        title,
        icon: '⚡',
        actions: [
          { emoji: '💸', label: 'Expense', href: '?new=expense', color: '#FF453A' },
          { emoji: '💰', label: 'Income', href: '?new=income', color: '#30D158' },
          { emoji: '🐷', label: 'Save', href: '?new=saving', color: '#BF5AF2' },
          { emoji: '🧾', label: 'Scan', href: '?new=expense&scan=1', color: '#FF9F0A' },
        ],
      }
    case 'recent':
      return {
        title,
        icon: '🧾',
        rows: txs.slice(0, 8).map((x) => ({ emoji: emojiOf(x, d), label: x.note || d.catMap.get(x.categoryId!)?.name || TYPE_META[x.type].label, value: signedAmount(x, c.accountId), signed: true })),
        empty: 'No transactions yet',
      }
    case 'categories': {
      const r = rangeFor(c.period)
      const m = new Map<number, number>()
      let total = 0
      for (const x of txs) if (x.type === 'expense' && x.categoryId != null && inRange(x.date, r)) {
        m.set(x.categoryId, (m.get(x.categoryId) ?? 0) + x.amount)
        total += x.amount
      }
      const top = [...m.entries()].sort((a, b) => b[1] - a[1])
      return {
        title: w.title || `${k.name} · ${PERIOD_LABEL[c.period ?? 'month']}`,
        icon: '🍩',
        value: total,
        sub: PERIOD_LABEL[c.period ?? 'month'],
        rows: top.slice(0, 6).map(([id, v]) => ({ emoji: d.catMap.get(id)?.emoji ?? '📦', label: d.catMap.get(id)?.name ?? '?', value: v, color: d.catMap.get(id)?.color })),
        split: top.slice(0, 5).map(([id, v]) => ({ label: d.catMap.get(id)?.name ?? '', v, color: d.catMap.get(id)?.color ?? '#888' })),
        empty: 'No spending yet',
      }
    }
    case 'bills': {
      const s = safeToSpend(d.accounts, d.txs, d.planned, d.goals, detectSubscriptions(d.txs), myDueDebts(d.people, d.debts), d.settings.safePlan as never)
      const subs = detectSubscriptions(d.txs)
      const upcoming = [
        ...d.planned.filter((p) => p.active && p.type !== 'income').map((p) => ({ name: p.note || 'Planned', amount: p.amount, date: p.next })),
        ...subs.map((x) => ({ name: x.name, amount: x.amount, date: x.next })),
      ]
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 6)
      return {
        title,
        icon: '🗓️',
        value: s.upcomingBills,
        sub: 'due this month',
        rows: upcoming.map((u) => ({ emoji: '🧾', label: `${u.name} · ${new Date(u.date + 'T00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`, value: u.amount })),
        empty: 'No upcoming bills',
      }
    }
    case 'week': {
      const bars = weekBars(txs, 'expense')
      const sum = bars.reduce((s, b) => s + b.v, 0)
      return { title, icon: '📊', value: sum, sub: 'spent in 7 days', bars }
    }
    case 'inbox':
      return { title, icon: '📥', valueText: String(d.inbox.length), sub: d.inbox.length ? 'to categorize' : 'all caught up', tone: d.inbox.length ? 'warn' : 'good' }
    case 'networth': {
      const list = d.accounts.filter((a) => !a.archived).map((a) => ({ emoji: a.emoji, label: a.name, value: accountBalance(a, d.txs) }))
      return { title, icon: '🏦', value: list.reduce((s, a) => s + a.value, 0), sub: `${list.length} accounts`, rows: list }
    }
    case 'ledger': {
      const s = summarizeAll(d.people, d.debts)
      const rows = s.rows.filter((r) => r.balance !== 0).sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance))
      return {
        title,
        icon: '🤝',
        value: s.net,
        sign: true,
        sub: `get ${fmt(s.get, true)} · give ${fmt(s.give, true)}`,
        tone: s.overdueGet + s.overdueGive > 0 ? 'warn' : s.net >= 0 ? 'good' : 'bad',
        split: [
          { label: 'Get', v: s.get, color: '#30D158' },
          { label: 'Give', v: s.give, color: '#FF453A' },
        ],
        rows: rows.slice(0, 7).map((r) => ({ emoji: r.overdue > 0 ? '⏰' : r.balance > 0 ? '🟢' : '🔴', label: r.person.name, value: r.balance, signed: true })),
        empty: 'No open balances',
      }
    }
    case 'streak': {
      const days = new Set(d.txs.map((x) => dayKey(x.date)))
      let n = 0
      const cur = new Date()
      if (!days.has(dayKey(todayISO()))) cur.setDate(cur.getDate() - 1)
      while (days.has(dayKey(toKey(cur)))) {
        n++
        cur.setDate(cur.getDate() - 1)
      }
      return { title, icon: '🔥', valueText: `${n}`, sub: n === 1 ? 'day streak' : 'days streak', tone: n >= 3 ? 'good' : 'warn', progress: Math.min(1, n / 30) }
    }
  }
}

function toKey(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T00:00`
}
function weekBars(txs: Transaction[], type: 'expense') {
  return Array.from({ length: 7 }, (_, i) => {
    const dt = new Date()
    dt.setDate(dt.getDate() - 6 + i)
    const k = dayKey(toKey(dt))
    return { label: dt.toLocaleDateString('en-US', { weekday: 'narrow' }), v: txs.filter((x) => x.type === type && dayKey(x.date) === k).reduce((s, x) => s + x.amount, 0), hi: i === 6 }
  })
}
function emojiOf(x: Transaction, d: AppData) {
  return (x.categoryId != null && d.catMap.get(x.categoryId)?.emoji) || TYPE_META[x.type].emoji
}
export function fmt(n: number, compact = false) {
  const cur = getCurrency()
  if (compact && Math.abs(n) >= 1000) return `${cur} ${new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n)}`
  return `${cur} ${new Intl.NumberFormat('en-US', { maximumFractionDigits: Math.abs(n) >= 1000 ? 0 : 2 }).format(n)}`
}

/** JSON the native home-screen widgets read (written on every data change) */
export function widgetSnapshot(widgets: WidgetDef[], d: AppData) {
  return {
    v: 1,
    at: Date.now(),
    currency: getCurrency(),
    widgets: widgets.map((w) => ({ id: w.id, type: w.type, size: w.size, config: w.config, data: computeWidget(w, d) })),
  }
}

// ───────── Home-screen widgets (iPhone / Android): one small, ready-to-show summary ─────────
export interface HomeSummary {
  v: 1
  at: number
  currency: string
  /** amounts hidden (privacy mode) */
  hidden: boolean
  safe: { value: string; sub: string; tone: 'good' | 'warn' | 'bad'; progress: number }
  balance: string
  today: string
  month: string
  top: { emoji: string; name: string; value: string; share: number }[]
}

export function homeSummary(d: AppData, hidden = false): HomeSummary {
  const base: Pick<WidgetDef, 'size' | 'order' | 'pinned'> & { config: WidgetConfig } = { size: 'small', order: 0, pinned: false, config: { bg: 'glass', color: '' } }
  const safe = computeWidget({ ...base, type: 'safe' }, d)
  const bal = computeWidget({ ...base, type: 'balance' }, d)
  const today = computeWidget({ ...base, type: 'today' }, d)
  const month = dayKey(todayISO()).slice(0, 7)
  const cats = new Map<number, number>()
  let spent = 0
  for (const x of d.txs) {
    if (x.type !== 'expense' || x.date.slice(0, 7) !== month) continue
    spent += x.amount
    if (x.categoryId != null) cats.set(x.categoryId, (cats.get(x.categoryId) ?? 0) + x.amount)
  }
  const cur = getCurrency()
  const money = (v: number) => (hidden ? '••••' : `${cur} ${fmt(v)}`)
  return {
    v: 1,
    at: Date.now(),
    currency: cur,
    hidden,
    safe: { value: money(safe.value ?? 0), sub: hidden ? 'Safe to spend today' : (safe.sub ?? ''), tone: (safe.tone as HomeSummary['safe']['tone']) ?? 'good', progress: Math.max(0, Math.min(1, safe.progress ?? 0)) },
    balance: money(bal.value ?? 0),
    today: money(today.value ?? 0),
    month: money(spent),
    top: [...cats.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([id, v]) => ({ emoji: d.catMap.get(id)?.emoji ?? '🏷️', name: d.catMap.get(id)?.name ?? 'Other', value: money(v), share: spent ? v / spent : 0 })),
  }
}
