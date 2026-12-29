// Core data model for Money Note. Everything is stored locally (IndexedDB) first.

/**
 * Every money movement has one of these types.
 *  income      – money you earned (salary, freelance, gifts)       → balance +
 *  expense     – money you spent                                  → balance −
 *  deposit     – money put in that is not income (cash in, refund, loan received) → balance +
 *  withdrawal  – money taken out that is not an expense (ATM cash, lending)       → balance −
 *  saving      – money moved to savings / a goal                  → balance −, savings +
 *  transfer    – between two of your own accounts                 → neutral overall
 */
export type TxType = 'income' | 'expense' | 'deposit' | 'withdrawal' | 'saving' | 'transfer'

export const TX_TYPES: TxType[] = ['expense', 'income', 'deposit', 'withdrawal', 'saving', 'transfer']

export interface Account {
  id?: number
  name: string
  emoji: string
  color: string
  kind: 'cash' | 'bank' | 'card' | 'wallet' | 'savings'
  /** Last 4 digits of card / account – used to match bank SMS automatically */
  mask?: string
  openingBalance: number
  /** Savings accounts are excluded from Safe-to-Spend */
  excludeFromSpendable?: boolean
  /** false = this account's money is NOT counted in "my total balance" (e.g. a credit card) */
  inBalance?: boolean
  archived?: boolean
  order: number
  createdAt: number
}

export interface Category {
  id?: number
  name: string
  emoji: string
  color: string
  /** Which transaction types this category is offered for */
  kind: 'expense' | 'income'
  order: number
  archived?: boolean
}

export interface Transaction {
  id?: number
  type: TxType
  amount: number
  /** ISO date-time string */
  date: string
  categoryId?: number
  accountId: number
  /** For transfers: destination account */
  toAccountId?: number
  /** Transfers only: also count this transfer as spending (e.g. paying a credit card bill) */
  asExpense?: boolean
  goalId?: number
  note?: string
  merchant?: string
  /** Receipt / photo attached as data URL (compressed) */
  photo?: string
  /** Multi-currency: original currency + amount; `amount` is always in the base currency */
  currency?: string
  origAmount?: number
  fxRate?: number
  tax?: number
  /** set when this transaction was created from a Friends ledger entry */
  debtId?: number
  /** Where this record came from */
  source: 'manual' | 'sms' | 'email' | 'share' | 'planned' | 'import' | 'notification'
  createdAt: number
}

export interface Budget {
  id?: number
  name: string
  amount: number
  period: 'daily' | 'weekly' | 'monthly' | 'yearly'
  /** recurring = repeats every period · project = one-off between start and end (trip, wedding…) */
  timing?: 'recurring' | 'project'
  /** project budgets: yyyy-mm-dd */
  start?: string
  end?: string
  /** Empty = all expense categories */
  categoryIds: number[]
  accountId?: number
  emoji: string
  createdAt: number
}

export interface Goal {
  id?: number
  name: string
  emoji: string
  color: string
  target: number
  deadline?: string
  createdAt: number
  done?: boolean
}

export interface Planned {
  id?: number
  /** optional attachment (photo or PDF as a compressed picture); stays on this device */
  photo?: string
  type: TxType
  amount: number
  categoryId?: number
  accountId: number
  note?: string
  every: 'day' | 'week' | 'month' | 'year'
  /** Next due date (yyyy-mm-dd) */
  next: string
  /** Auto-add when due, otherwise just remind */
  auto: boolean
  active: boolean
  /** what it is: subscription, credit card, bill… (wording, icons, grouping) */
  kind?: BillKind
  emoji?: string
  /** remind this many days before the due date (0 = on the day) */
  remind?: number[]
  /** amount changes each time (card statement, electricity) */
  varies?: boolean
  /** free trial: `next` is the day it ends */
  trial?: boolean
  /** credit card being paid off (a payment = transfer to this card) */
  cardId?: number
  /** due day of the month (keeps the 31st after short months) */
  day?: number
  /** loans: the full amount to repay, and how much is already paid (grows with every payment) */
  total?: number
  paidSoFar?: number
}
export type BillKind = 'subscription' | 'card' | 'bill' | 'rent' | 'loan' | 'income' | 'other'

/** A captured bank SMS / email / shared text waiting for the user to confirm */
export interface InboxItem {
  id?: number
  raw: string
  source: 'sms' | 'email' | 'share' | 'paste' | 'notification'
  receivedAt: number
  parsed: ParsedMessage
  status: 'pending' | 'saved' | 'dismissed'
}

export interface ParsedMessage {
  amount?: number
  currency?: string
  type?: TxType
  merchant?: string
  mask?: string
  balance?: number
  confidence: number
}

/** Learned merchant → category mapping, so the app gets smarter over time */
export interface Rule {
  id?: number
  keyword: string
  categoryId: number
  type: TxType
  hits: number
}

export interface Setting {
  key: string
  value: unknown
}

export type ThemeMode = 'system' | 'light' | 'dark'

// ───────── Shared spaces (couples, families, roommates, trips) ─────────
export type SpaceKind = 'couple' | 'family' | 'roommates' | 'trip' | 'group'

/** What *I* share into a space. Every member decides independently (asymmetric). */
export interface Sharing {
  paused: boolean
  expenses: boolean
  /** 'all' or only these category names */
  categories: 'all' | string[]
  income: boolean
  /** savings, deposits & withdrawals */
  savings: boolean
  /** 'full' = with notes & merchants, 'amounts' = category + amount only */
  details: 'full' | 'amounts'
  /** ids of my accounts whose balance I share */
  accounts: number[]
  ledger: 'off' | 'totals' | 'full'
  goals: boolean
  /** share only transactions from this day (yyyy-mm-dd) */
  since: string
}

export interface SpaceMember {
  uid: string
  name: string
  role: 'owner' | 'member'
}

export interface SpaceBudget {
  id: string
  name: string
  emoji: string
  amount: number
  period: 'weekly' | 'monthly'
  /** category names; empty = all shared expenses */
  categories: string[]
}
export interface SpaceGoal {
  id: string
  name: string
  emoji: string
  target: number
  deadline?: string
}
export interface SpaceContribution {
  id: string
  goalId: string
  amount: number
  date: string
}

export interface Space {
  id: string
  name: string
  emoji: string
  kind: SpaceKind
  ownerId: string
  myUid: string
  members: SpaceMember[]
  /** current space key (base64) — only on this device */
  key?: string
  keyVersion: number
  sharing: Sharing
  /** space-level things I created (others see them via the encrypted items) */
  mine: { budgets: SpaceBudget[]; goals: SpaceGoal[]; contribs: SpaceContribution[] }
  /** item id → content hash of what I last published */
  published?: Record<string, string>
  joinedAt: number
  demo?: boolean
}

export type SharedPayload =
  | { kind: 'profile'; name: string; color: string }
  | { kind: 'sharing'; s: Omit<Sharing, 'accounts' | 'categories'> & { categories: 'all' | string[]; accounts: string[] } }
  | { kind: 'tx'; type: TxType; amount: number; date: string; cat?: { name: string; emoji: string; color: string }; note?: string; currency?: string }
  | { kind: 'account'; name: string; emoji: string; balance: number }
  | { kind: 'ledger'; get: number; give: number; people?: { name: string; balance: number }[] }
  | { kind: 'goal'; name: string; emoji: string; target: number; saved: number }
  | ({ kind: 'sbudget' } & SpaceBudget)
  | ({ kind: 'sgoal' } & SpaceGoal)
  | ({ kind: 'contrib' } & SpaceContribution)

/** Decrypted shared item cached on this device */
export interface SpaceItem {
  key: string
  sid: string
  iid: string
  owner: string
  data: SharedPayload
  updatedAt: number
}

// ───────── Friends ledger (money lent & borrowed) ─────────
export interface Person {
  id?: number
  name: string
  emoji?: string
  color: string
  phone?: string
  note?: string
  /** currency of this friend's ledger (default: main currency), e.g. INR for a friend in India */
  currency?: string
  archived?: boolean
  createdAt: number
}

/**
 * One money movement with a friend.
 *  gave – I gave money (I lent, or I paid them back)  → they owe me more / I owe them less
 *  got  – I got money (I borrowed, or they paid me back) → I owe them more / they owe me less
 */
export interface Debt {
  id?: number
  /** optional attachment (photo or PDF as a compressed picture); stays on this device */
  photo?: string
  personId: number
  kind: 'gave' | 'got'
  /** in this entry's own currency (`currency`) — never converted */
  amount: number
  /** currency of this entry (e.g. INR and AED entries with the same friend are kept apart).
   *  Missing on older entries: they use the friend's currency. */
  currency?: string
  /** yyyy-mm-ddThh:mm */
  date: string
  /** when it should be returned (yyyy-mm-dd) */
  dueDate?: string
  note?: string
  /** linked wallet transaction when "also update my account" is on */
  txId?: number
  accountId?: number
  createdAt: number
}

export type WidgetType =
  | 'safe'
  | 'balance'
  | 'today'
  | 'month'
  | 'budget'
  | 'goal'
  | 'quickadd'
  | 'recent'
  | 'categories'
  | 'bills'
  | 'week'
  | 'inbox'
  | 'networth'
  | 'streak'
  | 'ledger'
export type WidgetSize = 'small' | 'medium' | 'large'
export type WidgetBg = 'glass' | 'solid' | 'gradient' | 'card'

export interface WidgetConfig {
  accountId?: number
  period?: 'today' | 'week' | 'month' | 'year'
  budgetId?: number
  goalId?: number
  bg: WidgetBg
  color: string
  hideAmounts?: boolean
  compact?: boolean
}

/** A widget the user created. Rendered in-app and exported to native home-screen widgets. */
export interface WidgetDef {
  id?: number
  type: WidgetType
  size: WidgetSize
  title?: string
  config: WidgetConfig
  order: number
  /** also show on the Overview screen */
  pinned: boolean
  /** other app screens it appears on (Overview is `pinned`) */
  places?: WidgetPlace[]
}
export type WidgetPlace = 'tracking' | 'budgets' | 'friends'

// ───────── Notification center ─────────
export type NoticeKind = 'welcome' | 'tip' | 'reminder' | 'budget' | 'bill' | 'friend' | 'goal' | 'summary' | 'news'
export interface Notice {
  id?: number
  /** unique: the same reminder is never added twice */
  key: string
  kind: NoticeKind
  title: string
  body: string
  icon: string
  at: number
  /** 0 = unread, 1 = read (numbers, so it can be indexed) */
  read: 0 | 1
  /** where tapping it goes */
  action?: { tab?: 'tracking' | 'overview' | 'budgets' | 'friends' | 'more'; route?: string; params?: Record<string, unknown>; url?: string; safeSetup?: boolean }
}

// ───────── Water tracker ─────────
export interface WaterLog {
  id?: number
  /** when (ms) */
  at: number
  /** millilitres */
  ml: number
}
export interface WaterSettings {
  /** daily goal in ml */
  goal: number
  unit: 'ml' | 'oz'
  /** quick-add sizes in ml */
  sizes: number[]
  show: boolean
  /** were reminders on when the tracker was switched off? (restored when it is switched on again) */
  remindersWere?: boolean
  /** for the suggested goal */
  weight?: number
  activity?: 'low' | 'normal' | 'high'
  hot?: boolean
  reminders: { on: boolean; start: string; end: string; every: number; smart: boolean }
}

// ───────── Investments ─────────
export type InvestmentKind = 'stocks' | 'funds' | 'gold' | 'crypto' | 'deposit' | 'property' | 'retirement' | 'other'
export interface Investment {
  id?: number
  /** optional attachment (photo or PDF as a compressed picture); stays on this device */
  photo?: string
  name: string
  kind: InvestmentKind
  /** money put in */
  invested: number
  /** what it is worth now */
  value: number
  note?: string
  /** currency of invested/value (default: main currency) */
  currency?: string
  createdAt: number
  updatedAt: number
}
