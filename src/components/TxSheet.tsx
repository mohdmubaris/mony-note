import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useMemo, useRef, useState } from 'react'
import { db } from '../db'
import { learn, suggestCategory } from '../lib/capture'
import { allCurrencies, currencyLabel, toBase } from '../lib/fx'
import { getCurrency, money, toLocalISO, TYPE_META } from '../lib/format'
import { compressImage, scanFile } from '../lib/ocr'
import { useData, useUI, type TxDraft } from '../store'
import { TX_TYPES, type Category, type Goal, type Transaction, type TxType } from '../types'
import { GoalSheet } from './GoalSheet'
import { CategorySheet } from './CategorySheet'
import { CategoryPicker } from './CategoryPicker'
import { Icon } from './Icon'
import { confirmDialog, Sheet, spring, Toggle, useMedia } from './ui'
import { PERSON_COLORS, saveDebt } from '../lib/ledger'
import { canPickContact, pickContact } from '../lib/contacts'
import { tap, warn } from '../lib/haptics'
import { canAddNow } from '../lib/capture'
import { limitReached } from '../screens/Pro'
import type { Person } from '../types'

/** Split a bill: who shares it, equal or custom amounts. Your share = the rest. */
export interface SplitState {
  on: boolean
  ids: number[]
  me: boolean
  custom: Record<number, string>
}
const round2 = (n: number) => Math.round(n * 100) / 100
export function splitShares(total: number, s: SplitState) {
  const fixed = s.ids.filter((id) => s.custom[id] != null && s.custom[id] !== '')
  const fixedSum = fixed.reduce((sum, id) => sum + (Number(s.custom[id]) || 0), 0)
  const free = s.ids.filter((id) => !fixed.includes(id))
  const each = free.length + (s.me ? 1 : 0) > 0 ? Math.max(0, total - fixedSum) / (free.length + (s.me ? 1 : 0)) : 0
  const friends = s.ids.map((id) => ({ id, amount: round2(fixed.includes(id) ? Number(s.custom[id]) || 0 : each) }))
  const mine = round2(Math.max(0, total - friends.reduce((sum, x) => sum + x.amount, 0)))
  return { friends, mine }
}

function SplitBox({ people, split, setSplit, amount, cur }: { people: Person[]; split: SplitState; setSplit: (s: SplitState) => void; amount: number; cur: string }) {
  const shares = splitShares(amount, split)
  // add a friend / partner right here — they're saved to Friends and ticked in this split
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const addPerson = async (n = name, ph = phone) => {
    const clean = n.trim().slice(0, 40)
    if (!clean) return
    const existing = people.find((p) => p.name.toLowerCase() === clean.toLowerCase())
    const id = existing?.id ?? (await db.people.add({ name: clean, phone: ph.trim() || undefined, color: PERSON_COLORS[people.length % PERSON_COLORS.length], createdAt: Date.now() }))
    if (id != null && !split.ids.includes(id)) setSplit({ ...split, on: true, ids: [...split.ids, id] })
    setName('')
    setPhone('')
    setAdding(false)
  }
  const fromContacts = async () => {
    const c = await pickContact().catch(() => null)
    if (c?.name) await addPerson(c.name, c.phone ?? '')
  }
  const toggle = (id: number) => setSplit({ ...split, ids: split.ids.includes(id) ? split.ids.filter((x) => x !== id) : [...split.ids, id] })
  return (
    <div className={`split-box${split.on ? ' on' : ''}`}>
      <button type="button" className="split-head" onClick={() => setSplit({ ...split, on: !split.on })}>
        <span>👥</span>
        <b className="grow">Split with friends</b>
        <span className="muted">{split.on ? (split.ids.length ? `${split.ids.length + (split.me ? 1 : 0)} people` : 'choose who') : 'off'}</span>
      </button>
      <AnimatePresence initial={false}>
        {split.on && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: 'hidden' }}>
            {
              <>
                <div className="chips" style={{ marginTop: 8 }}>
                  <button type="button" className={`chip${split.me ? ' on' : ''}`} onClick={() => setSplit({ ...split, me: !split.me })}>
                    🙋 Me
                  </button>
                  {people.map((p) => (
                    <button type="button" key={p.id} className={`chip${split.ids.includes(p.id!) ? ' on' : ''}`} onClick={() => toggle(p.id!)}>
                      {p.emoji ?? '👤'} {p.name}
                    </button>
                  ))}
                  <button type="button" className="chip split-add" onClick={() => setAdding((a) => !a)}>
                    ＋ Add friend or partner
                  </button>
                </div>
                <AnimatePresence initial={false}>
                  {adding && (
                    <motion.div className="split-new" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
                      <input
                        className="input"
                        autoFocus
                        placeholder="Name — e.g. Sara, My wife"
                        value={name}
                        maxLength={40}
                        onChange={(e) => setName(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && addPerson()}
                      />
                      <input className="input" inputMode="tel" placeholder="Phone (optional, for WhatsApp reminders)" value={phone} maxLength={20} onChange={(e) => setPhone(e.target.value.replace(/[^\d+ ]/g, ''))} onKeyDown={(e) => e.key === 'Enter' && addPerson()} />
                      <div className="hstack" style={{ gap: 8 }}>
                        {canPickContact() && (
                          <button type="button" className="btn sm" onClick={fromContacts}>
                            📇 From contacts
                          </button>
                        )}
                        <button type="button" className="btn primary sm grow" disabled={!name.trim()} onClick={() => addPerson()}>
                          Add & split
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
                {people.length === 0 && !adding && (
                  <p className="muted" style={{ fontSize: 12.5, margin: '6px 2px 0' }}>
                    Tap “Add friend or partner” — they're saved to your Friends too.
                  </p>
                )}
                {split.ids.length > 0 && (
                  <div className="split-list">
                    {split.me && (
                      <div className="split-row">
                        <span>🙋 My share</span>
                        <b>
                          {cur} {shares.mine.toLocaleString()}
                        </b>
                      </div>
                    )}
                    {shares.friends.map((x) => {
                      const p = people.find((q) => q.id === x.id)
                      return (
                        <div key={x.id} className="split-row">
                          <span>
                            {p?.emoji ?? '👤'} {p?.name} owes you
                          </span>
                          <input
                            className="input num"
                            inputMode="decimal"
                            placeholder={String(x.amount)}
                            value={split.custom[x.id] ?? ''}
                            onChange={(e) => setSplit({ ...split, custom: { ...split.custom, [x.id]: e.target.value.replace(/[^0-9.]/g, '') } })}
                          />
                        </div>
                      )
                    })}
                    <div className="muted" style={{ fontSize: 12, lineHeight: 1.45 }}>
                      Equal split — type an amount to change someone's share. Only your share counts as your spending; your friends' shares go to the Friends ledger as money they owe you.
                    </div>
                  </div>
                )}
              </>
            }
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export function TxSheet() {
  const { txDraft, closeTx } = useUI()
  // keep the last draft so the form can still render during the closing animation
  const last = useRef<TxDraft | null>(null)
  if (txDraft) last.current = txDraft
  const d = txDraft ?? last.current
  const [title, setTitle] = useState<string | null>(null)
  return (
    <Sheet open={!!txDraft} onClose={closeTx} full title={title ?? (d?.id ? 'Edit' : d?.inboxId ? 'Confirm transaction' : 'New transaction')}>
      {d && <TxForm key={String(d.id ?? d.inboxId ?? 'new')} d={d} onTitle={setTitle} />}
    </Sheet>
  )
}

/** a brand-new expense/income starts by choosing the category */
const startsWithPicker = (d: TxDraft) => !d.id && !d.inboxId && !d.skipPicker && d.categoryId == null && !d.amount && (d.type == null || d.type === 'expense' || d.type === 'income')

function TxForm({ d, onTitle }: { d: TxDraft; onTitle: (t: string | null) => void }) {
  const data = useData()
  const ui = useUI()
  const { closeTx, celebrate, toast, accountId: viewAcc } = ui
  const coarse = useMedia('(pointer: coarse)')
  const base = (data?.settings.currency as string) || getCurrency()

  const [type, setType] = useState<TxType>(d.type ?? 'expense')
  const [amountStr, setAmountStr] = useState(d.origAmount != null ? String(d.origAmount) : d.amount ? String(d.amount) : '')
  const [cur, setCur] = useState(d.currency ?? base)
  const [categoryId, setCategoryId] = useState<number | undefined>(d.categoryId)
  const [newCat, setNewCat] = useState<Partial<Category> | null>(null)
  const [step, setStep] = useState<'category' | 'form'>(() => (startsWithPicker(d) ? 'category' : 'form'))
  const [details, setDetails] = useState(false)
  const [newGoal, setNewGoal] = useState<Partial<Goal> | null>(null)
  const [accountId, setAccountId] = useState<number | undefined>(d.accountId ?? (viewAcc !== 'all' ? viewAcc : undefined))
  const [toAccountId, setToAccountId] = useState<number | undefined>(d.toAccountId)
  const [asExpense, setAsExpense] = useState(!!d.asExpense)
  const [goalId, setGoalId] = useState<number | undefined>(d.goalId)
  const [date, setDate] = useState(d.date ?? toLocalISO(new Date()))
  const [note, setNote] = useState(d.note ?? '')
  const [photo, setPhoto] = useState<string | undefined>(d.photo)
  const [tax, setTax] = useState<number | undefined>(d.tax)
  const [scan, setScan] = useState<{ p: number; label: string } | null>(null)
  const [converted, setConverted] = useState<number | null>(null)
  const [shake, setShake] = useState(0)
  const [split, setSplit] = useState<SplitState>({ on: false, ids: [], me: true, custom: {} })
  const splitting = split.on && split.ids.length > 0 && type === 'expense' && !d.id
  const splitCount = split.on && split.ids.length ? split.ids.length + (split.me ? 1 : 0) : 0
  const openSplit = () => {
    setSplit({ ...split, on: true })
    // quick keypad screen: the split lives in Details; full form: scroll down to it
    if (step === 'category') setDetails(true)
    setTimeout(() => document.querySelector('.split-box')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 120)
  }
  const fileRef = useRef<HTMLInputElement>(null)
  const scanRef = useRef<HTMLInputElement>(null)

  const accounts = data?.accounts.filter((a) => !a.archived) ?? []
  const defaultAcc = data?.settings.defaultAccount as number | undefined
  useEffect(() => {
    if (accountId != null && accounts.some((a) => a.id === accountId)) return
    const pick = accounts.find((a) => a.id === defaultAcc) ?? accounts[0]
    if (pick) setAccountId(pick.id)
  }, [accountId, accounts, defaultAcc])

  const catKind = type === 'income' || type === 'deposit' ? 'income' : 'expense'
  const cats = useMemo(() => (data?.categories ?? []).filter((c) => c.kind === catKind && !c.archived), [data, catKind])
  const amount = evalAmount(amountStr)
  const meta = TYPE_META[type]
  // notes I used before for this category (newest first) → one tap to reuse
  const noteIdeas = useMemo(() => {
    const out: string[] = []
    const cur = note.trim().toLowerCase()
    for (const x of data?.txs ?? []) {
      if (out.length >= 5) break
      if (categoryId != null ? x.categoryId !== categoryId : x.type !== type) continue
      const n = (x.note || x.merchant || '').trim()
      if (n && n.toLowerCase() !== cur && !out.some((o) => o.toLowerCase() === n.toLowerCase())) out.push(n)
    }
    return out
  }, [data?.txs, categoryId, type, note])
  const noteChips = noteIdeas.length > 0 && (
    <div className="sugg">
      {noteIdeas.map((n) => (
        <motion.button key={n} type="button" whileTap={{ scale: 0.92 }} className="sugg-chip" onClick={() => setNote(n)}>
          {n}
        </motion.button>
      ))}
    </div>
  )

  // live currency conversion preview
  useEffect(() => {
    let live = true
    if (cur === base || !amount) {
      setConverted(null)
      return
    }
    toBase(amount, cur, base).then((r) => live && setConverted(r ? r.amount : null))
    return () => {
      live = false
    }
  }, [amount, cur, base])

  // smart category suggestion from note / merchant
  useEffect(() => {
    if (categoryId != null || note.length < 3) return
    const t = setTimeout(async () => {
      const s = await suggestCategory(note)
      if (s != null) setCategoryId(s)
    }, 350)
    return () => clearTimeout(t)
  }, [note, categoryId])

  const press = (k: string) => {
    setAmountStr((s) => {
      if (k === '⌫') return s.slice(0, -1)
      if (k === '+' || k === '-') {
        if (!s) return s
        return /[+-]$/.test(s) ? s.slice(0, -1) + k : s + k
      }
      const cur = s.split(/[+-]/).pop() ?? ''
      if (k === '.') return cur.includes('.') ? s : s + (cur ? '.' : '0.')
      if (cur.includes('.') && cur.split('.')[1].length >= 2) return s
      if (cur === '0') return s.slice(0, -1) + k
      if (cur.replace('.', '').length >= 10 || s.length >= 40) return s
      return s + k
    })
    tap()
  }

  // desktop: type numbers anywhere
  useEffect(() => {
    if (coarse) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return
      if (/^[0-9]$/.test(e.key) || e.key === '.' || e.key === '+' || e.key === '-') press(e.key)
      else if (e.key === 'Backspace') press('⌫')
      else if (e.key === 'Enter') save()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  async function onScan(file: File) {
    setScan({ p: 0.02, label: 'Starting…' })
    try {
      const [r, img] = await Promise.all([
        scanFile(file, (p, label) => setScan({ p, label })),
        file.type.startsWith('image/') ? compressImage(file) : Promise.resolve(undefined),
      ])
      if (r.total) setAmountStr(String(r.total))
      if (r.currency) setCur(r.currency)
      if (r.merchant && !note) setNote(r.merchant)
      if (r.date) setDate(r.date + 'T' + date.slice(11, 16))
      if (r.tax) setTax(r.tax)
      if (img) setPhoto(img)
      toast(r.total ? `Receipt read: ${money(r.total, { cur: false })}${r.tax ? ` · tax ${r.tax}` : ''}` : 'Could not find a total — please check', r.total ? '🧾' : '⚠️')
    } catch {
      toast('Scan failed. Try a clearer photo.', '⚠️')
    } finally {
      setScan(null)
    }
  }

  async function save() {
    if (!amount || accountId == null) {
      setShake((s) => s + 1)
      warn()
      return
    }
    if (type === 'transfer' && (toAccountId == null || toAccountId === accountId)) {
      toast('Choose a different "To" account', '🔁')
      return
    }
    // free plan: after the entry limit, new entries need Pro (editing stays free)
    if (d.id == null && !(await canAddNow())) {
      warn()
      closeTx()
      return limitReached(ui)
    }
    let finalAmount = amount
    const extra: Partial<Transaction> = { currency: undefined, origAmount: undefined, fxRate: undefined }
    if (cur !== base) {
      const r = await toBase(amount, cur, base)
      if (!r) {
        toast(`No exchange rate for ${cur} (offline?)`, '🌐')
        return
      }
      finalAmount = r.amount
      Object.assign(extra, { currency: cur, origAmount: amount, fxRate: r.rate })
    }
    const tx: Transaction = {
      type,
      amount: finalAmount,
      date,
      categoryId: type === 'transfer' || type === 'saving' ? undefined : categoryId,
      accountId,
      toAccountId: type === 'transfer' ? toAccountId : undefined,
      asExpense: type === 'transfer' && asExpense ? true : undefined,
      goalId: type === 'saving' || type === 'withdrawal' ? goalId : undefined,
      note: note.trim() || undefined,
      merchant: d.merchant ?? (note.trim() || undefined),
      photo,
      tax,
      source: d.source ?? 'manual',
      createdAt: d.createdAt ?? Date.now(),
      ...extra,
    }
    if (splitting) {
      const ratio = amount ? finalAmount / amount : 1
      const shares = splitShares(amount, split)
      const label = note.trim() || data?.catMap.get(categoryId ?? -1)?.name || 'Shared bill'
      for (const x of shares.friends) {
        const person = data?.people.find((p) => p.id === x.id)
        if (!person || x.amount <= 0) continue
        const pc = person.currency || base
        let share = round2(x.amount * ratio)
        if (pc !== base) share = round2((await toBase(share, base, pc))?.amount ?? share)
        await saveDebt(
          { personId: person.id!, kind: 'gave', amount: share, date, note: `Split · ${label}`, accountId, createdAt: Date.now() },
          { recordInAccount: true, personName: person.name, currency: pc },
        )
      }
      const mine = round2(shares.mine * ratio)
      if (mine > 0) await db.transactions.add({ ...tx, amount: mine, note: (tx.note ? tx.note + ' · ' : '') + `split ${shares.friends.length + (split.me ? 1 : 0)} ways` })
      toast(`Split saved · ${shares.friends.length} friend${shares.friends.length > 1 ? 's' : ''} owe you`, '👥')
    } else if (d.id) await db.transactions.update(d.id, tx as never)
    else await db.transactions.add(tx)
    if (d.inboxId) await db.inbox.update(d.inboxId, { status: 'saved' })
    if (tx.merchant && tx.categoryId != null) await learn(tx.merchant, tx.categoryId, type)
    closeTx()
    setTimeout(() => celebrate(type, finalAmount), 360)
  }

  async function remove() {
    if (!d.id) return
    if (!(await confirmDialog({ title: 'Delete transaction?', text: 'This cannot be undone.', ok: 'Delete', danger: true }))) return
    await db.transactions.delete(d.id)
    closeTx()
    toast('Transaction deleted', '🗑️')
  }

  useEffect(() => {
    onTitle(step === 'category' ? (type === 'income' ? 'Track income' : 'Track expense') : null)
    return () => onTitle(null)
  }, [step, type, onTitle])

  if (!data) return null

  if (step === 'category') {
    const sel = categoryId != null ? data.catMap.get(categoryId) : undefined
    const acc = data.accMap.get(accountId ?? -1)
    const dt = new Date(date)
    const expr = /[+-]/.test(amountStr.replace(/^-/, ''))
    return (
      <>
        <CategoryPicker
          d={data}
          kind={type === 'income' ? 'income' : 'expense'}
          selectedId={categoryId}
          padOpen={!!sel}
          onKind={(k) => (setType(k), setCategoryId(undefined))}
          onPick={(c) => {
            setType(c.kind === 'income' ? 'income' : 'expense')
            setCategoryId(categoryId === c.id ? undefined : c.id)
          }}
          onOther={(t) => {
            setType(t)
            setCategoryId(undefined)
            setStep('form')
          }}
        />
        <AnimatePresence>
          {sel && (
            <motion.div
              key="pad"
              className="qpad"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%', transition: { duration: 0.2 } }}
              transition={{ type: 'spring', stiffness: 460, damping: 40 }}
              style={{ '--c': sel.color, '--tc': meta.color } as React.CSSProperties}
            >
              {accounts.length > 1 && (
                <div className="qpad-accs" role="radiogroup" aria-label={type === 'income' ? 'To account' : 'From account'}>
                  {accounts.map((a) => (
                    <motion.button
                      key={a.id}
                      whileTap={{ scale: 0.94 }}
                      role="radio"
                      aria-checked={accountId === a.id}
                      className={`qpad-acc${accountId === a.id ? ' on' : ''}`}
                      style={{ '--ac': a.color } as React.CSSProperties}
                      onClick={() => setAccountId(a.id)}
                    >
                      <span>{a.emoji}</span>
                      {a.name}
                    </motion.button>
                  ))}
                </div>
              )}
              <div className="qpad-top">
                <motion.button whileTap={{ scale: 0.9 }} className={`qpad-key soft${note ? ' has' : ''}`} onClick={() => setDetails(true)} aria-label="Note & details">
                  <Icon name="message" size={24} />
                </motion.button>
                <motion.button whileTap={{ scale: 0.9 }} className={`qpad-key soft${photo ? ' has' : ''}`} onClick={() => scanRef.current?.click()} aria-label="Scan receipt or add photo">
                  {scan ? <span className="qpad-scan">{Math.round(scan.p * 100)}%</span> : <Icon name="camera" size={24} />}
                </motion.button>
                {type === 'expense' && !d.id && (
                  <motion.button whileTap={{ scale: 0.9 }} className={`qpad-key soft${splitCount ? ' has' : ''}`} onClick={openSplit} aria-label="Split with friends">
                    <span style={{ fontSize: 20 }}>👥</span>
                  </motion.button>
                )}
                <motion.div key={shake} animate={shake ? { x: [0, -10, 10, -6, 6, 0] } : {}} className="qpad-amount" onClick={() => setDetails(true)}>
                  <span className="num">
                    {cur} {amountStr || '0'}
                  </span>
                  {(expr || acc) && (
                    <small>
                      {expr ? <>= {money(amount, { cur: false })} · </> : null}
                      {acc ? `${acc.emoji} ${acc.name}` : ''}
                    </small>
                  )}
                </motion.div>
                <input ref={scanRef} hidden type="file" accept="image/*,application/pdf" onChange={(e) => e.target.files?.[0] && onScan(e.target.files[0])} />
              </div>
              <div className="qpad-grid">
                {['1', '2', '3', 'date', '4', '5', '6', '+', '7', '8', '9', '-', '.', '0', '⌫', 'ok'].map((k) =>
                  k === 'date' ? (
                    <label key={k} className="qpad-key soft qpad-date">
                      <b>{dt.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit' })}</b>
                      <small>{dt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</small>
                      <input type="datetime-local" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Date and time" />
                    </label>
                  ) : k === 'ok' ? (
                    <motion.button key={k} whileTap={{ scale: 0.92 }} className="qpad-key ok" onClick={save} aria-label={`Save ${meta.label.toLowerCase()}`}>
                      <Icon name="check" size={28} stroke={3} />
                    </motion.button>
                  ) : (
                    <motion.button
                      key={k}
                      whileTap={{ scale: 0.92 }}
                      className={`qpad-key${k === '+' || k === '-' || k === '⌫' || k === '.' ? ' soft' : ''}`}
                      onClick={() => press(k)}
                      aria-label={k === '⌫' ? 'Backspace' : k === '-' ? 'Minus' : k === '+' ? 'Plus' : k}
                    >
                      {k === '⌫' ? <Icon name="backspace" /> : k === '-' ? '−' : k}
                    </motion.button>
                  ),
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* note, account, currency (and a way to the full form) */}
        <Sheet open={details} onClose={() => setDetails(false)} title="Details">
          <div className="field">
            <label>Note / merchant</label>
            <input autoFocus className="input" value={note} placeholder="What was it for?" onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && setDetails(false)} />
            {noteChips}
          </div>
          <div className="field">
            <label>Account</label>
            <div className="chips">
              {accounts.map((a) => (
                <button key={a.id} className={`chip${accountId === a.id ? ' on' : ''}`} style={{ '--c': a.color } as React.CSSProperties} onClick={() => setAccountId(a.id)}>
                  {a.emoji} {a.name}
                </button>
              ))}
            </div>
          </div>
          {type === 'expense' && !d.id && <SplitBox people={data.people.filter((p) => !p.archived)} split={split} setSplit={setSplit} amount={amount} cur={cur} />}
          <div className="field">
            <label>Currency</label>
            <select className="input" value={cur} onChange={(e) => setCur(e.target.value)}>
              {[base, ...allCurrencies().filter((c) => c !== base)].map((c) => (
                <option key={c} value={c}>{currencyLabel(c)}</option>
              ))}
            </select>
          </div>
          {photo && (
            <div style={{ position: 'relative', marginBottom: 12 }}>
              <img src={photo} alt="Attached receipt" style={{ width: '100%', maxHeight: 150, objectFit: 'cover', borderRadius: 16 }} />
              <button className="icon-btn" style={{ position: 'absolute', top: 8, right: 8, width: 34, height: 34 }} onClick={() => setPhoto(undefined)} aria-label="Remove photo">
                <Icon name="close" size={16} />
              </button>
            </div>
          )}
          <button className="btn primary block" onClick={() => setDetails(false)}>
            Done
          </button>
          <button className="btn block mt" onClick={() => (setDetails(false), setStep('form'))}>
            All options
          </button>
        </Sheet>
      </>
    )
  }

  const chosen = categoryId != null ? data.catMap.get(categoryId) : undefined
  const pickFirst = type === 'expense' || type === 'income'

  return (
    <motion.div initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }} style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      {/* Type picker */}
      <div className="chips" style={{ margin: '0 -18px', padding: '2px 18px 8px' }}>
        {TX_TYPES.map((t) => (
          <motion.button
            key={t}
            whileTap={{ scale: 0.92 }}
            className={`chip${t === type ? ' on' : ''}`}
            style={{ '--c': TYPE_META[t].color } as React.CSSProperties}
            onClick={() => {
              setType(t)
              setCategoryId(undefined)
            }}
          >
            <span>{TYPE_META[t].emoji}</span>
            {TYPE_META[t].label}
          </motion.button>
        ))}
      </div>

      {/* Amount */}
      <motion.div
        key={shake}
        animate={shake ? { x: [0, -12, 12, -8, 8, 0] } : {}}
        transition={{ duration: 0.4 }}
        style={{ textAlign: 'center', padding: '14px 0 6px' }}
      >
        <div className="muted" style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
          {meta.hint}
        </div>
        <div className="hstack" style={{ justifyContent: 'center', gap: 10 }}>
          <select
            value={cur}
            onChange={(e) => setCur(e.target.value)}
            aria-label="Currency"
            style={{ background: 'var(--card-2)', border: 0, borderRadius: 10, padding: '6px 8px', fontWeight: 700, fontSize: 15 }}
          >
            {[base, ...allCurrencies().filter((c) => c !== base)].map((c) => (
              <option key={c} value={c} title={currencyLabel(c)}>
                {c}
              </option>
            ))}
          </select>
          {coarse ? (
            <motion.div
              className="num"
              style={{ fontSize: 50, fontWeight: 800, letterSpacing: '-0.03em', color: meta.color, minWidth: 60, fontFamily: 'var(--font-display)' }}
              animate={{ color: meta.color }}
            >
              {amountStr || '0'}
            </motion.div>
          ) : (
            <input
              autoFocus
              className="num"
              inputMode="decimal"
              value={amountStr}
              placeholder="0"
              onChange={(e) => setAmountStr(e.target.value.replace(/[^0-9.]/g, ''))}
              onKeyDown={(e) => e.key === 'Enter' && save()}
              style={{
                width: `${Math.max(2, amountStr.length + 1)}ch`,
                maxWidth: 320,
                fontSize: 50,
                fontWeight: 800,
                border: 0,
                background: 'transparent',
                color: meta.color,
                textAlign: 'center',
                fontFamily: 'var(--font-display)',
                letterSpacing: '-0.03em',
              }}
            />
          )}
        </div>
        <AnimatePresence>
          {converted != null && (
            <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="muted num" style={{ fontSize: 14, marginTop: 4 }}>
              ≈ {money(converted)} at live rate
            </motion.div>
          )}
        </AnimatePresence>
        {tax != null && <div className="muted" style={{ fontSize: 13 }}>incl. tax {tax}</div>}
      </motion.div>

      {/* Scan + photo */}
      <div className="hstack" style={{ justifyContent: 'center', gap: 8, marginBottom: 10 }}>
        <button className="chip" onClick={() => scanRef.current?.click()}>
          <Icon name="scan" size={18} /> Scan receipt / PDF
        </button>
        <button className="chip" onClick={() => fileRef.current?.click()}>
          <Icon name="camera" size={18} /> {photo ? 'Change photo' : 'Photo'}
        </button>
        {type === 'expense' && !d.id && (
          <button className={`chip split-chip${split.on ? ' on' : ''}`} onClick={openSplit}>
            👥 Split{splitCount ? ` · ${splitCount}` : ''}
          </button>
        )}
        <input ref={scanRef} hidden type="file" accept="image/*,application/pdf" capture={undefined} onChange={(e) => e.target.files?.[0] && onScan(e.target.files[0])} />
        <input
          ref={fileRef}
          hidden
          type="file"
          accept="image/*"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            if (f) setPhoto(await compressImage(f))
          }}
        />
      </div>
      <AnimatePresence>
        {scan && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} style={{ marginBottom: 12 }}>
            <div className="muted center" style={{ fontSize: 13, marginBottom: 6 }}>
              {scan.label}
            </div>
            <div className="progress">
              <motion.i animate={{ width: `${scan.p * 100}%` }} style={{ '--c': 'var(--accent)' } as React.CSSProperties} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {photo && (
        <div style={{ position: 'relative', marginBottom: 12 }}>
          <img src={photo} alt="Attached receipt" style={{ width: '100%', maxHeight: 160, objectFit: 'cover', borderRadius: 16 }} />
          <button className="icon-btn" style={{ position: 'absolute', top: 8, right: 8, width: 34, height: 34 }} onClick={() => setPhoto(undefined)} aria-label="Remove photo">
            <Icon name="close" size={16} />
          </button>
        </div>
      )}

      {/* Category / goal / to-account */}
      {type === 'transfer' ? (
        <Picker label="To account">
          {accounts
            .filter((a) => a.id !== accountId)
            .map((a) => (
              <PickItem key={a.id} on={toAccountId === a.id} emoji={a.emoji} label={a.name} color={a.color} onClick={() => setToAccountId(a.id)} />
            ))}
        </Picker>
      ) : null}
      {type === 'transfer' ? (
        <div className="list mb">
          <div className="row">
            <div className="main">
              <div className="title">Count as spending</div>
              <div className="sub">e.g. paying your credit card bill: it shows in Expenses too</div>
            </div>
            <Toggle on={asExpense} onChange={setAsExpense} />
          </div>
        </div>
      ) : type === 'saving' || type === 'withdrawal' ? (
        type === 'saving' || data.goals.length ? (
          <Picker label={type === 'saving' ? 'Saving goal (optional)' : 'From saving goal (optional)'}>
            {data.goals
              .filter((g) => !g.done)
              .map((g) => (
                <PickItem key={g.id} on={goalId === g.id} emoji={g.emoji} label={g.name} color={g.color} onClick={() => setGoalId(goalId === g.id ? undefined : g.id)} />
              ))}
            <PickItem on={false} emoji="➕" label="New goal" color="var(--accent)" onClick={() => setNewGoal({})} />
          </Picker>
        ) : null
      ) : null}
      {pickFirst && (
        <motion.button whileTap={{ scale: 0.97 }} className="chosen-cat" style={{ '--c': chosen?.color ?? 'var(--accent)' } as React.CSSProperties} onClick={() => setStep('category')}>
          <span className="chosen-cat-ic">{chosen?.emoji ?? '🏷️'}</span>
          <span className="grow">
            <span className="muted" style={{ fontSize: 12.5, fontWeight: 600 }}>Category</span>
            <b>{chosen?.name ?? 'Choose a category'}</b>
          </span>
          <span style={{ color: 'var(--accent)', fontWeight: 600, fontSize: 15 }}>Change</span>
        </motion.button>
      )}
      {!pickFirst && type !== 'transfer' && type !== 'saving' && (
        <Picker label="Category (optional)">
          {cats.map((c) => (
            <PickItem key={c.id} on={categoryId === c.id} emoji={c.emoji} label={c.name} color={c.color} onClick={() => setCategoryId(categoryId === c.id ? undefined : c.id)} />
          ))}
          <PickItem on={false} emoji="➕" label="New" color="var(--accent)" onClick={() => setNewCat({ kind: catKind })} />
        </Picker>
      )}
      <GoalSheet edit={newGoal} onClose={() => setNewGoal(null)} onCreated={(id) => setGoalId(id)} />
      {!pickFirst && type !== 'transfer' && type !== 'saving' && (
        <CategorySheet edit={newCat} onClose={() => setNewCat(null)} onCreated={(id) => setCategoryId(id)} />
      )}

      <Picker label={type === 'transfer' ? 'From account' : 'Account'} row>
        {accounts.map((a) => (
          <button key={a.id} className={`chip${accountId === a.id ? ' on' : ''}`} style={{ '--c': a.color } as React.CSSProperties} onClick={() => setAccountId(a.id)}>
            {a.emoji} {a.name}
          </button>
        ))}
      </Picker>

      <div className="grid-2" style={{ marginTop: 4 }}>
        <div className="field">
          <label>Date & time</label>
          <input className="input" type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="field">
          <label>Note / merchant</label>
          <input className="input" value={note} placeholder="What was it for?" onChange={(e) => setNote(e.target.value)} />
        </div>
      </div>
      {noteChips && <div style={{ margin: '-6px 0 12px' }}>{noteChips}</div>}
      {type === 'expense' && !d.id && <SplitBox people={data.people.filter((p) => !p.archived)} split={split} setSplit={setSplit} amount={amount} cur={cur} />}

      {d.id && (
        <button className="btn danger block" style={{ marginBottom: 12 }} onClick={remove}>
          <Icon name="trash" size={18} /> Delete
        </button>
      )}

      <div style={{ flex: 1 }} />

      {/* Keypad (touch devices) */}
      {coarse && (
        <div
          style={{
            position: 'sticky',
            bottom: 'calc(-20px - var(--safe-b))',
            margin: '8px -18px calc(-20px - var(--safe-b))',
            padding: '10px 14px calc(14px + var(--safe-b))',
            background: 'var(--glass-strong)',
            backdropFilter: 'blur(30px)',
            WebkitBackdropFilter: 'blur(30px)',
            borderTop: '1px solid var(--sep)',
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr) 1.15fr', gap: 8 }}>
            {['1', '2', '3', '⌫', '4', '5', '6', 'save', '7', '8', '9', '.', '0'].map((k) =>
              k === 'save' ? (
                <motion.button
                  key={k}
                  whileTap={{ scale: 0.94 }}
                  onClick={save}
                  style={{ gridRow: 'span 3', borderRadius: 16, background: meta.color, color: '#fff', fontWeight: 800, fontSize: 18, display: 'grid', placeItems: 'center' }}
                  aria-label="Save"
                >
                  <Icon name="check" size={30} stroke={3} />
                </motion.button>
              ) : (
                <motion.button
                  key={k}
                  whileTap={{ scale: 0.9, backgroundColor: 'var(--card-3)' }}
                  transition={spring}
                  onClick={() => press(k)}
                  className="num"
                  style={{
                    height: 52,
                    borderRadius: 14,
                    background: 'var(--card-2)',
                    fontSize: 24,
                    fontWeight: 600,
                    gridColumn: k === '0' ? 'span 2' : undefined,
                    display: 'grid',
                    placeItems: 'center',
                  }}
                  aria-label={k === '⌫' ? 'Backspace' : k}
                >
                  {k === '⌫' ? <Icon name="backspace" /> : k}
                </motion.button>
              ),
            )}
          </div>
        </div>
      )}
      {!coarse && (
        <motion.button whileTap={{ scale: 0.97 }} className="btn block" style={{ background: meta.color, color: '#fff', marginTop: 8 }} onClick={save}>
          <Icon name="check" /> Save {meta.label.toLowerCase()}
          <span style={{ opacity: 0.7, fontWeight: 500, fontSize: 14 }}>· Enter</span>
        </motion.button>
      )}
    </motion.div>
  )
}

function Picker({ label, children, row }: { label: string; children: React.ReactNode; row?: boolean }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <div className="section-title sm" style={{ margin: '6px 4px 8px' }}>
        {label}
      </div>
      {row ? (
        <div className="chips">{children}</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(78px, 1fr))', gap: 6 }}>{children}</div>
      )}
    </div>
  )
}

function PickItem({ on, emoji, label, color, onClick }: { on: boolean; emoji: string; label: string; color: string; onClick: () => void }) {
  return (
    <motion.button
      whileTap={{ scale: 0.9 }}
      onClick={onClick}
      style={{
        padding: '10px 4px 8px',
        borderRadius: 16,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 4,
        background: on ? `color-mix(in srgb, ${color} 20%, transparent)` : 'transparent',
        outline: on ? `2px solid ${color}` : '2px solid transparent',
        transition: 'background .2s, outline-color .2s',
      }}
    >
      <motion.span className="emo lg" animate={{ scale: on ? 1.15 : 1 }} transition={spring} style={{ fontSize: 28, lineHeight: 1, '--c': color } as React.CSSProperties}>
        {emoji}
      </motion.span>
      <span style={{ fontSize: 12, fontWeight: 600, textAlign: 'center', lineHeight: 1.2, color: on ? 'var(--text)' : 'var(--text-2)', overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
        {label}
      </span>
    </motion.button>
  )
}

/** "12.5+3-1" → 14.5 (the keypad can add amounts up); never negative */
export function evalAmount(s: string) {
  const parts = s.match(/[+-]?[0-9]*\.?[0-9]*/g)?.filter((p) => p && p !== '+' && p !== '-') ?? []
  const v = parts.reduce((sum, p) => sum + (parseFloat(p) || 0), 0)
  return Math.max(0, Math.round(v * 100) / 100)
}
