import Dexie, { type EntityTable } from 'dexie'
import { currencyFromDevice } from './lib/locale'
import { accountId, categoryId, installSyncHooks, migrateIds } from './lib/syncCore'
import type { Account, Budget, Category, Debt, Goal, InboxItem, Investment, Notice, Person, Planned, Rule, Setting, Space, SpaceItem, Transaction, WaterLog, WidgetDef } from './types'

export class MonyDB extends Dexie {
  accounts!: EntityTable<Account, 'id'>
  categories!: EntityTable<Category, 'id'>
  transactions!: EntityTable<Transaction, 'id'>
  budgets!: EntityTable<Budget, 'id'>
  goals!: EntityTable<Goal, 'id'>
  planned!: EntityTable<Planned, 'id'>
  inbox!: EntityTable<InboxItem, 'id'>
  rules!: EntityTable<Rule, 'id'>
  settings!: EntityTable<Setting, 'key'>
  widgets!: EntityTable<WidgetDef, 'id'>
  people!: EntityTable<Person, 'id'>
  debts!: EntityTable<Debt, 'id'>
  spaces!: EntityTable<Space, 'id'>
  spaceItems!: EntityTable<SpaceItem, 'key'>
  notices!: EntityTable<Notice, 'id'>
  investments!: EntityTable<Investment, 'id'>
  water!: EntityTable<WaterLog, 'id'>

  constructor(name = 'mony-note') {
    super(name)
    this.version(1).stores({
      accounts: '++id, order',
      categories: '++id, kind, order',
      transactions: '++id, date, type, categoryId, accountId, goalId, [accountId+date]',
      budgets: '++id',
      goals: '++id',
      planned: '++id, next, active',
      inbox: '++id, status, receivedAt',
      rules: '++id, &keyword',
      settings: '&key',
    })
    // v2: customizable widgets
    this.version(2).stores({ widgets: '++id, order' })
    // v3: friends ledger
    this.version(3).stores({ people: '++id, name', debts: '++id, personId, date, dueDate' })
    // v4: shared spaces (couples / groups)
    this.version(4).stores({ spaces: '&id', spaceItems: '&key, sid' })
    // v5: notification center + investments
    this.version(5).stores({ notices: '++id, &key, at, read', investments: '++id, kind' })
    // v6: water tracker
    this.version(6).stores({ water: '++id, at' })
    // ids, modified times and deletions for multi-device sync
    installSyncHooks(this)
  }
}

export const db = new MonyDB()

// Default categories (A–Z, like the category picker). Existing users get the missing ones added once.
export const DEFAULT_EXPENSE: [string, string, string][] = [
  ['Baby', '👶', '#FFB340'],
  ['Beauty', '💄', '#FF6482'],
  ['Bills', '🧾', '#5E9BFF'],
  ['Books', '📚', '#BF5AF2'],
  ['Car', '🚗', '#FF453A'],
  ['Cigarettes', '🚬', '#8E8E93'],
  ['Clothing', '👕', '#64D2FF'],
  ['Eating Out', '🍟', '#FF453A'],
  ['Education', '🎓', '#5E5CE6'],
  ['Electricity', '💡', '#FFD60A'],
  ['Electronics', '🔌', '#30B0C7'],
  ['EMI & Loans', '🏦', '#8E8E93'],
  ['Entertainment', '🎬', '#AC8EFF'],
  ['Family', '👨‍👩‍👧', '#FF9F0A'],
  ['Food', '🍽️', '#FF9F0A'],
  ['Fruits', '🍎', '#FF453A'],
  ['Furniture', '🛋️', '#FF9F0A'],
  ['Gasoline', '⛽', '#FF6B35'],
  ['Gift', '🎁', '#FF375F'],
  ['Groceries', '🛒', '#30D158'],
  ['Health', '💊', '#FF453A'],
  ['Home', '🏠', '#BF5AF2'],
  ['Insurance', '🛡️', '#FFB340'],
  ['Mobile', '📱', '#64D2FF'],
  ['Office', '🗄️', '#FF9F0A'],
  ['Pets', '🐶', '#AC8E68'],
  ['Rent', '🔑', '#BF5AF2'],
  ['Shopping', '🛍️', '#FF375F'],
  ['Snacks', '🍪', '#FFB340'],
  ['Social', '🤝', '#FF6482'],
  ['Sport', '🏋️', '#32D74B'],
  ['Tax', '🏛️', '#30D158'],
  ['Telephone', '📞', '#30B0C7'],
  ['Tips', '💁', '#FFB340'],
  ['Transportation', '🚌', '#FF6B35'],
  ['Travel', '✈️', '#0A84FF'],
  ['Vegetables', '🥕', '#FF9F0A'],
  ['Other', '📦', '#98989D'],
]

export const DEFAULT_INCOME: [string, string, string][] = [
  ['Business', '💼', '#0A84FF'],
  ['Dividends', '📈', '#30D158'],
  ['Freelance', '💻', '#5E5CE6'],
  ['Gifts', '🎁', '#FF6482'],
  ['Grants', '🪙', '#FFB340'],
  ['Investment', '💹', '#0A84FF'],
  ['Opportunity', '🍀', '#30D158'],
  ['Refund', '↩️', '#30D158'],
  ['Rents', '🏘️', '#30D158'],
  ['Salary', '💵', '#30D158'],
  ['Sales', '🏷️', '#FF453A'],
  ['Ticket', '🎟️', '#FF9F0A'],
  ['Other Income', '✨', '#FFD60A'],
]

// names in the old defaults that already cover a new one (don't add near-duplicates)
const COVERED: Record<string, string[]> = {
  Bills: ['bills & utilities'],
  Electricity: ['bills & utilities'],
  Gift: ['tips & gifts'],
  Tips: ['tips & gifts'],
}

/** One-time clean-up: merges categories with exactly the same name (left by an early bug). Nothing is lost. */
export async function mergeDuplicateCategories() {
  if (await db.settings.get('catsDedupe1')) return
  await db.transaction('rw', [db.categories, db.transactions, db.budgets, db.rules, db.settings], async () => {
    if (await db.settings.get('catsDedupe1')) return
    const keep = new Map<string, number>()
    const remap = new Map<number, number>()
    for (const c of (await db.categories.toArray()).sort((a, b) => a.id! - b.id!)) {
      if (c.archived) continue
      const k = c.kind + '|' + c.name.trim().toLowerCase()
      const first = keep.get(k)
      if (first == null) keep.set(k, c.id!)
      else remap.set(c.id!, first)
    }
    if (remap.size) {
      await db.transactions.toCollection().modify((x) => {
        if (x.categoryId != null && remap.has(x.categoryId)) x.categoryId = remap.get(x.categoryId)
      })
      await db.budgets.toCollection().modify((b) => {
        b.categoryIds = [...new Set(b.categoryIds.map((id) => remap.get(id) ?? id))]
      })
      await db.rules.toCollection().modify((r) => {
        const cid = (r as { categoryId?: number }).categoryId
        if (cid != null && remap.has(cid)) (r as { categoryId?: number }).categoryId = remap.get(cid)
      })
      await db.categories.bulkDelete([...remap.keys()])
    }
    await db.settings.put({ key: 'catsDedupe1', value: true })
  })
}

/**
 * One-time clean-up: an early start-up bug could create the default accounts twice (same name, created
 * milliseconds apart). Merges each twin into one; its transactions, budgets, plans and friend entries move over.
 * Accounts a person created themselves (seconds or more apart) are never touched.
 */
export async function mergeTwinAccounts(d: MonyDB = db) {
  if (await d.settings.get('accTwins1')) return 0
  let merged = 0
  await d.transaction('rw', [d.accounts, d.transactions, d.budgets, d.planned, d.debts, d.widgets, d.spaces, d.settings], async () => {
    const all = (await d.accounts.toArray()).filter((a) => !a.archived)
    const remap = new Map<number, number>()
    const used = async (id: number) => (await d.transactions.where('accountId').equals(id).count()) + (await d.transactions.filter((x) => x.toAccountId === id).count())
    const groups = new Map<string, typeof all>()
    for (const a of all) {
      const k = a.name.trim().toLowerCase() + '|' + a.kind
      if (!groups.has(k)) groups.set(k, [])
      groups.get(k)!.push(a)
    }
    for (const list of groups.values()) {
      if (list.length < 2) continue
      // keep the one in use (or the name-based id shared by all devices)
      const scored = await Promise.all(list.map(async (a) => ({ a, n: await used(a.id!) })))
      scored.sort((x, y) => y.n - x.n || Number(y.a.id! < 2e9) - Number(x.a.id! < 2e9))
      const keep = scored[0].a
      for (const { a } of scored.slice(1)) {
        const twin = Math.abs(a.createdAt - keep.createdAt) < 5000 && !a.mask && (a.openingBalance || 0) === 0
        if (twin) remap.set(a.id!, keep.id!)
      }
    }
    if (remap.size) {
      const re = (id?: number) => (id != null && remap.has(id) ? remap.get(id) : id)
      await d.transactions.toCollection().modify((x) => {
        if (remap.has(x.accountId)) x.accountId = re(x.accountId)!
        if (x.toAccountId != null && remap.has(x.toAccountId)) x.toAccountId = re(x.toAccountId)
      })
      await d.budgets.toCollection().modify((b) => void (b.accountId = re(b.accountId)))
      await d.planned.toCollection().modify((p) => void (p.accountId = re(p.accountId)!))
      await d.debts.toCollection().modify((x) => void (x.accountId = re(x.accountId)))
      await d.widgets.toCollection().modify((w) => void (w.config = { ...w.config, accountId: re(w.config.accountId) }))
      await d.spaces.toCollection().modify((s) => void (s.sharing = { ...s.sharing, accounts: s.sharing.accounts.map((x) => re(x)!) }))
      await d.accounts.bulkDelete([...remap.keys()])
      merged = remap.size
      const sel = Number(localStorage.getItem('account'))
      if (sel && remap.has(sel)) localStorage.setItem('account', String(remap.get(sel)))
    }
    await d.settings.put({ key: 'accTwins1', value: true })
  })
  return merged
}

/** One-time upgrade for existing users: adds the new default categories they don't have yet. */
export async function addMissingDefaultCategories() {
  if (await db.settings.get('catsV2')) return
  await db.transaction('rw', [db.categories, db.settings], async () => {
    if (await db.settings.get('catsV2')) return
    const all = await db.categories.toArray()
    let order = all.length
    for (const [kind, list] of [['expense', DEFAULT_EXPENSE], ['income', DEFAULT_INCOME]] as const) {
      const have = new Set(all.filter((c) => c.kind === kind).map((c) => c.name.toLowerCase()))
      for (const [name, emoji, color] of list) {
        if (have.has(name.toLowerCase()) || (COVERED[name] ?? []).some((n) => have.has(n))) continue
        // same id on every device (mt 0 = an untouched default)
        await db.categories.put({ id: categoryId(kind, name), name, emoji, color, kind, order: order++, mt: 0 } as never)
      }
    }
    await db.settings.put({ key: 'catsV2', value: true })
  })
}

let seeding: Promise<void> | null = null

/** First-run setup: default wallet, categories and settings (safe to call many times) */
export function ensureSeed() {
  seeding ??= seed()
    .then(mergeDuplicateCategories)
    .then(addMissingDefaultCategories)
    .then(() => migrateIds(db))
    .then(() => mergeTwinAccounts(db))
    .then(() => undefined)
  return seeding
}

async function seed() {
  // the check runs inside the write transaction, so two tabs can't both seed
  await db.transaction('rw', [db.accounts, db.categories, db.settings], async () => {
    if (await db.settings.get('seeded')) return
    const now = Date.now()
    // defaults get the same ids on every device and mt 0 ("untouched"), so devices merge them cleanly
    await db.accounts.bulkAdd([
      { id: accountId('Wallet'), name: 'Wallet', emoji: '👛', color: '#0A84FF', kind: 'cash', openingBalance: 0, order: 0, createdAt: now, mt: 0 },
      { id: accountId('Bank'), name: 'Bank', emoji: '🏦', color: '#30D158', kind: 'bank', openingBalance: 0, order: 1, createdAt: now, mt: 0 },
    ] as never[])
    await db.categories.bulkAdd([
      ...DEFAULT_EXPENSE.map(([name, emoji, color], i) => ({ id: categoryId('expense', name), name, emoji, color, kind: 'expense' as const, order: i, mt: 0 })),
      ...DEFAULT_INCOME.map(([name, emoji, color], i) => ({ id: categoryId('income', name), name, emoji, color, kind: 'income' as const, order: i, mt: 0 })),
    ] as never[])
    await db.settings.bulkPut(
      [
      { key: 'seeded', value: true },
      { key: 'catsV2', value: true },
      { key: 'catsDedupe1', value: true },
      // currency from the device's time zone / language until the user allows location
      { key: 'currency', value: currencyFromDevice() },
      { key: 'theme', value: 'system' },
      { key: 'captureMode', value: 'ask' },
      { key: 'firstOpen', value: Date.now() },
      ].map((s) => ({ ...s, mt: 0 })),
    )
  })
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const s = await db.settings.get(key)
  return (s?.value as T) ?? fallback
}

export function setSetting(key: string, value: unknown) {
  return db.settings.put({ key, value })
}
