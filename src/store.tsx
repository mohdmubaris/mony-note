import { useLiveQuery } from 'dexie-react-hooks'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { db, setSetting } from './db'
import { setCurrency } from './lib/format'
import { currencyFromDevice } from './lib/locale'
import { saved } from './lib/haptics'
import type { Account, Budget, Category, Debt, Goal, InboxItem, Person, Planned, ThemeMode, Transaction, TxType, WidgetDef } from './types'

// ───────────────────────── Live data (updates every screen instantly, no refresh) ─────────────────────────

export interface AppData {
  accounts: Account[]
  categories: Category[]
  txs: Transaction[]
  budgets: Budget[]
  goals: Goal[]
  planned: Planned[]
  inbox: InboxItem[]
  widgets: WidgetDef[]
  people: Person[]
  debts: Debt[]
  settings: Record<string, unknown>
  catMap: Map<number, Category>
  accMap: Map<number, Account>
}

export function useData(): AppData | undefined {
  const raw = useLiveQuery(async () => {
    const [accounts, categories, txs, budgets, goals, planned, inbox, settingsRows, widgets, people, debts] = await Promise.all([
      db.accounts.orderBy('order').toArray(),
      db.categories.orderBy('order').toArray(),
      db.transactions.orderBy('date').reverse().toArray(),
      db.budgets.toArray(),
      db.goals.toArray(),
      db.planned.toArray(),
      db.inbox.where('status').equals('pending').reverse().sortBy('receivedAt'),
      db.settings.toArray(),
      db.widgets.orderBy('order').toArray(),
      db.people.orderBy('name').toArray(),
      db.debts.orderBy('date').toArray(),
    ])
    return { accounts, categories, txs, budgets, goals, planned, inbox, settingsRows, widgets, people, debts }
  })
  return useMemo(() => {
    if (!raw) return undefined
    const settings: Record<string, unknown> = {}
    for (const s of raw.settingsRows) settings[s.key] = s.value
    setCurrency((settings.currency as string) || currencyFromDevice())
    return {
      ...raw,
      settings,
      catMap: new Map(raw.categories.map((c) => [c.id!, c])),
      accMap: new Map(raw.accounts.map((a) => [a.id!, a])),
    }
  }, [raw])
}

// ───────────────────────── Navigation + UI state ─────────────────────────

export type Tab = 'tracking' | 'overview' | 'budgets' | 'friends' | 'more'
export type RouteName =
  | 'accounts'
  | 'categories'
  | 'goals'
  | 'planned'
  | 'settings'
  | 'notifications'
  | 'data'
  | 'privacy'
  | 'importexport'
  | 'about'
  | 'inbox'
  | 'capture-setup'
  | 'subscriptions'
  | 'month'
  | 'safe'
  | 'photos'
  | 'category'
  | 'account'
  | 'profile'
  | 'support'
  | 'donate'
  | 'widgets'
  | 'person'
  | 'legal'
  | 'space'
  | 'alerts'
  | 'investments'
  | 'quickadd'
  | 'bills'
  | 'pro'

export interface Route {
  key: number
  name: RouteName
  params?: Record<string, unknown>
}

export interface TxDraft extends Partial<Transaction> {
  inboxId?: number
  /** open the form directly (e.g. a dropped receipt), not the category picker */
  skipPicker?: boolean
}

export interface Burst {
  id: number
  type: TxType
  amount: number
}

export interface ToastAction {
  label: string
  run: () => void
}
interface Toast {
  id: number
  text: string
  icon?: string
  action?: ToastAction
}

interface UI {
  tab: Tab
  setTab: (t: Tab) => void
  stack: Route[]
  push: (name: RouteName, params?: Record<string, unknown>) => void
  pop: () => void
  txDraft: TxDraft | null
  openTx: (d?: TxDraft) => void
  closeTx: () => void
  toasts: Toast[]
  toast: (text: string, icon?: string, action?: ToastAction) => void
  dismissToast: (id: number) => void
  burst: Burst | null
  celebrate: (type: TxType, amount: number) => void
  privacy: boolean
  togglePrivacy: () => void
  accountId: number | 'all'
  setAccountId: (id: number | 'all') => void
}

const Ctx = createContext<UI>(null!)
export const useUI = () => useContext(Ctx)

let seq = 1

export function UIProvider({ children }: { children: ReactNode }) {
  const [tab, setTabState] = useState<Tab>(() => (localStorage.getItem('tab') as Tab) || 'tracking')
  const [stack, setStack] = useState<Route[]>([])
  const [txDraft, setTxDraft] = useState<TxDraft | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [burst, setBurst] = useState<Burst | null>(null)
  const [privacy, setPrivacy] = useState(() => localStorage.getItem('privacy') === '1')
  const [accountId, setAcc] = useState<number | 'all'>(() => {
    const v = localStorage.getItem('account')
    return v && v !== 'all' ? Number(v) : 'all'
  })

  const setTab = useCallback((t: Tab) => {
    localStorage.setItem('tab', t)
    // tabs are kept alive (see App), so showing one is cheap → switch right away, no waiting
    setTabState(t)
    setStack([])
  }, [])

  // Browser / Android back button pops the in-app stack
  const push = useCallback((name: RouteName, params?: Record<string, unknown>) => {
    history.pushState({ mony: true }, '')
    setStack((s) => [...s, { key: seq++, name, params }])
  }, [])
  const pop = useCallback(() => history.back(), [])
  const txOpen = useRef(false)
  useEffect(() => {
    const onPop = () => {
      if (txOpen.current) {
        txOpen.current = false
        setTxDraft(null)
      } else setStack((s) => s.slice(0, -1))
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const openTx = useCallback((d: TxDraft = {}) => {
    if (!txOpen.current) history.pushState({ mony: 'tx' }, '')
    txOpen.current = true
    setTxDraft(d)
  }, [])
  const closeTx = useCallback(() => history.back(), [])

  // a toast with an action (e.g. Undo) stays a little longer so there is time to tap it
  const toast = useCallback((text: string, icon?: string, action?: ToastAction) => {
    const id = seq++
    setToasts((t) => [...t.slice(-2), { id, text, icon, action }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), action ? 5000 : 2600)
  }, [])
  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), [])

  const celebrate = useCallback((type: TxType, amount: number) => {
    const id = seq++
    setBurst({ id, type, amount })
    saved()
    setTimeout(() => setBurst((b) => (b?.id === id ? null : b)), 1150)
  }, [])

  const togglePrivacy = useCallback(() => {
    setPrivacy((p) => {
      localStorage.setItem('privacy', p ? '0' : '1')
      return !p
    })
  }, [])
  useEffect(() => {
    document.documentElement.classList.toggle('privacy', privacy)
  }, [privacy])

  const setAccountId = useCallback((id: number | 'all') => {
    setAcc(id)
    localStorage.setItem('account', String(id))
  }, [])

  const value = useMemo(
    () => ({ tab, setTab, stack, push, pop, txDraft, openTx, closeTx, toasts, toast, dismissToast, burst, celebrate, privacy, togglePrivacy, accountId, setAccountId }),
    [tab, setTab, stack, push, pop, txDraft, openTx, closeTx, toasts, toast, dismissToast, burst, celebrate, privacy, togglePrivacy, accountId, setAccountId],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

// ───────────────────────── Appearance: palette, style, icons, text size ─────────────────────────

export type Palette = 'sunset' | 'ocean' | 'aurora' | 'forest' | 'candy' | 'mono' | 'royal' | 'lagoon' | 'ember' | 'azure' | 'pure'
export type UIStyle = 'glass' | 'solid' | 'minimal'
export type IconStyle = 'emoji' | 'badge' | 'mono'
export type TextSize = 'small' | 'default' | 'large'

export function useAppearance(s: Record<string, unknown> | undefined) {
  // Pro themes fall back to the default if Pro is not unlocked
  const picked = (s?.palette as Palette) || 'sunset'
  const palette = ['royal', 'lagoon', 'ember'].includes(picked) && !s?.pro ? 'sunset' : picked
  const style = (s?.uiStyle as UIStyle) || 'glass'
  // defaults: Sunset · Glass · Badges · small text (A-)
  const icons = (s?.iconStyle as IconStyle) || 'badge'
  const text = (s?.textSize as TextSize) || 'small'
  const motion = s?.reduceMotion ? 'reduce' : 'full'
  useEffect(() => {
    const r = document.documentElement.dataset
    r.palette = palette
    r.style = style
    r.icons = icons
    r.text = text
    r.motion = motion
    localStorage.setItem('look-cache', JSON.stringify({ palette, style, icons, text, motion }))
  }, [palette, style, icons, text, motion])
  return motion === 'reduce'
}

export function useTheme(mode: ThemeMode | undefined) {
  useEffect(() => {
    const m = mode || 'system'
    localStorage.setItem('theme-cache', m)
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = m === 'dark' || (m === 'system' && mq.matches)
      const root = document.documentElement
      root.dataset.theme = dark ? 'dark' : 'light'
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#000000' : '#f2f2f7')
    }
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [mode])
}

export function setTheme(mode: ThemeMode) {
  return setSetting('theme', mode)
}
