/**
 * Multi-device sync — the parts that don't need a network (fully unit-tested).
 *
 *  • Every record gets a globally unique id, so records made on different devices never clash.
 *    Default categories / accounts / learned rules get the SAME id on every device (hash of the name),
 *    so "Food" on the phone and "Food" on the laptop are one category.
 *  • Every record carries `mt` (last modified time). Deleting leaves a small "tombstone".
 *  • Two copies are merged record by record: the newer edit wins, deletions win over older edits.
 */
import type Dexie from 'dexie'
import type { Table } from 'dexie'

export const SYNC_TABLES = ['accounts', 'categories', 'transactions', 'budgets', 'goals', 'planned', 'rules', 'widgets', 'people', 'debts', 'spaces', 'investments', 'water', 'settings'] as const
export type SyncTable = (typeof SYNC_TABLES)[number]

/** settings that belong to one device only (never synced) */
export const LOCAL_SETTINGS = new Set([
  'pin',
  'fx',
  'session',
  'vaultKey',
  'vaultSalt',
  'vault',
  'seeded',
  'catsV2',
  'catsDedupe1',
  'accTwins1',
  'permsDone',
  'onboarded',
  'renewalAlertsSent',
  'lastBackup',
  'notif-ok',
  'icloudDir',
  'icloudAuto',
])

/** ids below this are old per-device numbers (1, 2, 3 …) that still need a global id */
export const LEGACY_MAX = 1_000_000_000

let last = 0
/** unique, roughly time-ordered id (fits safely in a JS number) */
export function newId() {
  const n = Date.now() * 1024 + Math.floor(Math.random() * 1024)
  last = n > last ? n : last + 1
  return last
}

/** stable id from a name: the same on every device (range 1e9 … 2e9, never clashes with newId) */
export function hashId(s: string) {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return LEGACY_MAX + ((h >>> 0) % LEGACY_MAX)
}
const norm = (s: string) => s.trim().toLowerCase()
export const categoryId = (kind: string, name: string) => hashId(`c|${kind}|${norm(name)}`)
export const accountId = (name: string) => hashId(`a|${norm(name)}`)
export const ruleId = (keyword: string) => hashId(`r|${norm(keyword)}`)

// ───────── per-database sync state (dirty flag, tombstones) ─────────
export interface Tomb {
  t: SyncTable
  k: string | number
  at: number
}
interface State {
  silent: number
  onChange: (() => void) | null
}
const states = new WeakMap<Dexie, State>()
const st = (d: Dexie) => {
  let s = states.get(d)
  if (!s) states.set(d, (s = { silent: 0, onChange: null }))
  return s
}
const lsKey = (d: Dexie, k: string) => `sync-${k}:${d.name}`

export function isDirty(d: Dexie) {
  return localStorage.getItem(lsKey(d, 'dirty')) === '1'
}
export function setDirty(d: Dexie, v: boolean) {
  localStorage.setItem(lsKey(d, 'dirty'), v ? '1' : '0')
}
/** called whenever this device changes synced data */
export function onLocalChange(d: Dexie, cb: (() => void) | null) {
  st(d).onChange = cb
}
const TOMB_DAYS = 120
export function getTombs(d: Dexie): Tomb[] {
  try {
    return JSON.parse(localStorage.getItem(lsKey(d, 'tombs')) || '[]')
  } catch {
    return []
  }
}
export function saveTombs(d: Dexie, tombs: Tomb[]) {
  const cutoff = Date.now() - TOMB_DAYS * 864e5
  const m = new Map<string, Tomb>()
  for (const x of tombs) {
    if (x.at < cutoff) continue
    const key = x.t + ':' + x.k
    const have = m.get(key)
    if (!have || have.at < x.at) m.set(key, x)
  }
  localStorage.setItem(lsKey(d, 'tombs'), JSON.stringify([...m.values()]))
}

const changed = (d: Dexie) => {
  setDirty(d, true)
  st(d).onChange?.()
}

/** Installs the id / modified-time / tombstone hooks. Call once, right after creating the database. */
export function installSyncHooks(d: Dexie) {
  for (const t of SYNC_TABLES) {
    const table = d.table(t)
    const isSettings = t === 'settings'
    table.hook('creating', function (pk, obj: Record<string, unknown>) {
      if (st(d).silent) return
      const fromSync = obj.mt != null // records coming from another device (or seeds) bring their own mt
      if (obj.mt == null) obj.mt = Date.now()
      if (isSettings && LOCAL_SETTINGS.has(obj.key as string)) return
      if (!fromSync) changed(d)
      if (!isSettings && t !== 'spaces' && pk == null && obj.id == null) {
        const id = t === 'rules' && typeof obj.keyword === 'string' ? ruleId(obj.keyword) : newId()
        obj.id = id
        return id
      }
    })
    table.hook('updating', function (m: object, pk) {
      const mods = m as Record<string, unknown>
      if (st(d).silent) return
      if ('mt' in mods) return // a merge from another device
      if (isSettings && LOCAL_SETTINGS.has(pk as string)) return
      // publishing to a shared space only updates device bookkeeping
      if (t === 'spaces' && Object.keys(mods).every((k) => k === 'published' || k.startsWith('published.'))) return
      changed(d)
      return { mt: Date.now() }
    })
    table.hook('deleting', function (pk) {
      if (st(d).silent) return
      if (isSettings && LOCAL_SETTINGS.has(pk as string)) return
      const tombs = getTombs(d)
      tombs.push({ t, k: pk as string | number, at: Date.now() })
      saveTombs(d, tombs)
      changed(d)
    })
  }
}

/** run DB writes without touching sync bookkeeping (id migration) */
async function silently<T>(d: Dexie, fn: () => Promise<T>) {
  st(d).silent++
  try {
    return await fn()
  } finally {
    st(d).silent--
  }
}

// ───────── one-time move from per-device ids to global ids ─────────
type Row = Record<string, unknown> & { id?: number }

/**
 * Gives every record that still has an old per-device id (1, 2, 3 …) a global id and fixes every
 * reference to it. Safe to run any time (only touches old ids), e.g. after restoring an old backup file.
 */
export async function migrateIds(d: Dexie): Promise<boolean> {
  const T = (n: string) => d.table(n) as Table<Row, number>
  const legacyIn = async (n: string) => (await T(n).toCollection().primaryKeys()).some((k) => typeof k === 'number' && k < LEGACY_MAX)
  const numeric = ['accounts', 'categories', 'transactions', 'budgets', 'goals', 'planned', 'rules', 'widgets', 'people', 'debts', 'investments']
  let any = false
  for (const n of numeric) if (await legacyIn(n)) any = true
  if (!any) return false

  await silently(d, () =>
    d.transaction('rw', [...numeric.map(T), d.table('spaces'), d.table('settings')], async () => {
      const maps: Record<string, Map<number, number>> = {}
      const rows: Record<string, Row[]> = {}
      for (const n of numeric) {
        const all = await T(n).toArray()
        rows[n] = all
        const used = new Set(all.filter((r) => r.id! >= LEGACY_MAX).map((r) => r.id!))
        const m = new Map<number, number>()
        // active records claim the name-based id first
        const legacy = all.filter((r) => r.id! < LEGACY_MAX).sort((a, b) => Number(!!a.archived) - Number(!!b.archived))
        for (const r of legacy) {
          let nid: number | undefined
          if (n === 'categories') nid = categoryId(String(r.kind), String(r.name))
          else if (n === 'accounts') nid = accountId(String(r.name))
          else if (n === 'rules') nid = ruleId(String(r.keyword))
          if (nid == null || used.has(nid)) nid = newId()
          used.add(nid)
          m.set(r.id!, nid)
        }
        maps[n] = m
      }
      const re = (n: string, v: unknown) => (typeof v === 'number' ? (maps[n].get(v) ?? v) : v)
      const fix: Record<string, (r: Row) => void> = {
        transactions: (r) => {
          r.categoryId = re('categories', r.categoryId)
          r.accountId = re('accounts', r.accountId)
          r.toAccountId = re('accounts', r.toAccountId)
          r.goalId = re('goals', r.goalId)
          r.debtId = re('debts', r.debtId)
        },
        budgets: (r) => {
          r.categoryIds = ((r.categoryIds as number[]) ?? []).map((x) => re('categories', x))
          r.accountId = re('accounts', r.accountId)
        },
        planned: (r) => {
          r.categoryId = re('categories', r.categoryId)
          r.accountId = re('accounts', r.accountId)
        },
        rules: (r) => void (r.categoryId = re('categories', r.categoryId)),
        debts: (r) => {
          r.personId = re('people', r.personId)
          r.txId = re('transactions', r.txId)
          r.accountId = re('accounts', r.accountId)
        },
        widgets: (r) => {
          const c = (r.config ?? {}) as Record<string, unknown>
          r.config = { ...c, accountId: re('accounts', c.accountId), budgetId: re('budgets', c.budgetId), goalId: re('goals', c.goalId) }
        },
      }
      for (const n of numeric) {
        const out = rows[n].map((r) => {
          const x: Row = { ...r, id: maps[n].get(r.id!) ?? r.id }
          fix[n]?.(x)
          for (const k of Object.keys(x)) if (x[k] === undefined) delete x[k]
          if (x.mt == null) x.mt = 0
          return x
        })
        await T(n).clear()
        await T(n).bulkAdd(out)
      }
      // shared spaces remember which of my accounts they show
      for (const s of await d.table('spaces').toArray()) {
        const acc = s.sharing?.accounts as number[] | undefined
        if (acc?.length) await d.table('spaces').put({ ...s, sharing: { ...s.sharing, accounts: acc.map((x) => re('accounts', x)) } })
      }
      for (const s of await d.table('settings').toArray()) if (s.mt == null) await d.table('settings').put({ ...s, mt: 0 })
      // the account filter chosen on this device
      const sel = Number(localStorage.getItem('account'))
      if (sel && maps.accounts.has(sel)) localStorage.setItem('account', String(maps.accounts.get(sel)))
    }),
  )
  return true
}

// ───────── snapshot + merge ─────────
export interface Snapshot {
  v: 1
  at: number
  tables: Partial<Record<SyncTable, Row[]>>
  tombs: Tomb[]
}

/** tables whose rows can carry an attachment (`photo`) */
export const PHOTO_TABLES = new Set<string>(['transactions', 'debts', 'planned', 'investments'])

/** Everything that syncs, as plain data. Attachments stay on the device where they were taken. */
export async function buildSnapshot(d: Dexie): Promise<Snapshot> {
  const tables: Snapshot['tables'] = {}
  for (const t of SYNC_TABLES) {
    let rows = (await d.table(t).toArray()) as Row[]
    if (t === 'settings') rows = rows.filter((r) => !LOCAL_SETTINGS.has(r.key as string))
    if (PHOTO_TABLES.has(t)) rows = rows.map((r) => (r.photo ? { ...r, photo: undefined, hasPhoto: true } : r))
    if (t === 'spaces') rows = rows.map((r) => ({ ...r, published: undefined }))
    tables[t] = rows
  }
  return { v: 1, at: Date.now(), tables, tombs: getTombs(d) }
}

const pkOf = (t: SyncTable, r: Row) => (t === 'settings' ? (r.key as string) : t === 'spaces' ? (r.id as unknown as string) : r.id!)
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Merges another device's snapshot into this database.
 * `firstSync`: this device has never synced → when both sides have an untouched record, take theirs.
 * `replace`: a different account signed in on this device → its data replaces what is here (no mixing).
 * Returns how many records were added/changed/removed here.
 */
export async function applySnapshot(
  d: Dexie,
  snap: Snapshot,
  firstSync: boolean,
  replace = false,
  onProgress?: (done: number, total: number) => void,
): Promise<number> {
  const total = SYNC_TABLES.reduce((a, t) => a + (snap.tables[t]?.length ?? 0), 0)
  let done = 0
  const tick = (k: number) => {
    done += k
    onProgress?.(Math.min(done, total), total)
  }
  tick(0)
  if (replace) {
    let n = 0
    await silently(d, () =>
      d.transaction('rw', SYNC_TABLES.map((t) => d.table(t)), async () => {
        for (const t of SYNC_TABLES) {
          const table = d.table(t)
          const keep = t === 'settings' ? ((await table.toArray()) as Row[]).filter((r) => LOCAL_SETTINGS.has(r.key as string)) : []
          await table.clear()
          const rows = [...keep, ...(snap.tables[t] ?? []).filter((r) => !(t === 'settings' && LOCAL_SETTINGS.has(r.key as string)))].map((r) => {
            const x: Row = { ...r, mt: Number(r.mt ?? 0) }
            delete x.hasPhoto
            if (t === 'spaces') x.published = {}
            for (const k of Object.keys(x)) if (x[k] === undefined) delete x[k]
            return x
          })
          for (let i = 0; i < rows.length; i += 400) {
            await table.bulkPut(rows.slice(i, i + 400))
            tick(Math.min(400, rows.length - i))
          }
          n += rows.length
        }
      }),
    )
    saveTombs(d, snap.tombs ?? [])
    setDirty(d, false)
    return n
  }
  const tombs = [...getTombs(d), ...(snap.tombs ?? [])]
  const tombAt = new Map<string, number>()
  for (const x of tombs) tombAt.set(x.t + ':' + x.k, Math.max(tombAt.get(x.t + ':' + x.k) ?? 0, x.at))
  let n = 0
  await d.transaction('rw', SYNC_TABLES.map((t) => d.table(t)), async () => {
    for (const t of SYNC_TABLES) {
      const table = d.table(t)
      const local = (await table.toArray()) as Row[]
      const lmap = new Map(local.map((r) => [pkOf(t, r), r]))
      const puts: Row[] = []
      for (const raw of snap.tables[t] ?? []) {
        const k = pkOf(t, raw)
        if (t === 'settings' && LOCAL_SETTINGS.has(k as string)) continue
        const rmt = Number(raw.mt ?? 0)
        const tb = tombAt.get(t + ':' + k)
        if (tb != null && tb > rmt) continue // deleted later somewhere
        const l = lmap.get(k)
        let r: Row = { ...raw, mt: rmt }
        if (l) {
          const lmt = Number(l.mt ?? 0)
          const takeTheirs = rmt > lmt || (rmt === lmt && firstSync)
          if (!takeTheirs) continue
          if (t === 'settings' && k === 'spaceIdentity') continue // keep this device's keys once it has them
          // device-only parts survive
          if (PHOTO_TABLES.has(t) && l.photo && !r.photo) r = { ...r, photo: l.photo }
          if (t === 'spaces') r = { ...r, published: l.published, key: r.key ?? l.key }
          delete r.hasPhoto
          if (same({ ...r, mt: 0 }, { ...l, mt: 0 })) continue
        } else {
          delete r.hasPhoto
          if (t === 'spaces') r = { ...r, published: {} }
        }
        for (const key of Object.keys(r)) if (r[key] === undefined) delete r[key]
        puts.push(r)
      }
      // learned rules: one per keyword (unique index) – make room for the incoming one
      if (t === 'rules' && puts.length) {
        const kw = new Map(puts.map((r) => [norm(String(r.keyword)), r.id]))
        const clash = local.filter((l) => kw.has(norm(String(l.keyword))) && kw.get(norm(String(l.keyword))) !== l.id).map((l) => l.id!)
        if (clash.length) await silently(d, () => table.bulkDelete(clash))
      }
      const dels = local.filter((l) => {
        const tb = tombAt.get(t + ':' + pkOf(t, l))
        return tb != null && tb > Number(l.mt ?? 0)
      })
      for (let i = 0; i < puts.length; i += 400) await table.bulkPut(puts.slice(i, i + 400))
      tick(snap.tables[t]?.length ?? 0)
      if (dels.length) await silently(d, () => table.bulkDelete(dels.map((l) => pkOf(t, l))))
      n += puts.length + dels.length
    }
  })
  saveTombs(d, tombs)
  return n
}
