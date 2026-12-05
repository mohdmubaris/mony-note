import { animate, motion, useMotionValue, useTransform, type PanInfo } from 'framer-motion'
import { useRef, useState } from 'react'
import { accountBalance, totalBalance } from '../lib/insights'
import { db } from '../db'
import { prettyTime, TYPE_META } from '../lib/format'
import { signedAmount } from '../lib/finance'
import { useUI, type AppData } from '../store'
import type { Transaction } from '../types'
import { Icon } from './Icon'
import { Amount, Sheet } from './ui'

export function txTitle(x: Transaction, d: AppData) {
  if (x.type === 'transfer') return `${d.accMap.get(x.accountId)?.name ?? '?'} → ${d.accMap.get(x.toAccountId!)?.name ?? '?'}`
  if (x.type === 'saving' && x.goalId != null) return d.goals.find((g) => g.id === x.goalId)?.name ?? 'Saving'
  const c = x.categoryId != null ? d.catMap.get(x.categoryId) : undefined
  return x.note || c?.name || TYPE_META[x.type].label
}

export function txEmoji(x: Transaction, d: AppData) {
  if (x.type === 'saving' && x.goalId != null) return d.goals.find((g) => g.id === x.goalId)?.emoji ?? '🐷'
  const c = x.categoryId != null ? d.catMap.get(x.categoryId) : undefined
  return c?.emoji ?? TYPE_META[x.type].emoji
}

const DEL_W = 88 // width of the red Delete button revealed by the first swipe

/** Delete a transaction and offer Undo (puts the very same record back, same id) */
export function useDeleteTx() {
  const { toast } = useUI()
  return async (x: Transaction) => {
    if (x.id == null) return
    const copy = { ...x }
    await db.transactions.delete(x.id)
    toast('Transaction deleted', '🗑️', {
      label: 'Undo',
      // without "mt" the sync hook stamps it as a new local change (newer than the delete), so other devices get it back too
      run: () => {
        const { mt: _mt, ...back } = copy as Transaction & { mt?: number }
        void db.transactions.put(back as Transaction)
      },
    })
  }
}

export function TxRow({ x, d, accountId }: { x: Transaction; d: AppData; accountId?: number }) {
  const { openTx } = useUI()
  const del = useDeleteTx()
  const c = x.categoryId != null ? d.catMap.get(x.categoryId) : undefined
  const signed = signedAmount(x, accountId)
  const subBits = [
    x.note && c ? c.name : null,
    x.type !== 'expense' && x.type !== 'income' ? TYPE_META[x.type].label : null,
    d.accounts.length > 1 && x.type !== 'transfer' ? d.accMap.get(x.accountId)?.name : null,
    prettyTime(x.date),
  ].filter(Boolean)

  // swipe left once → red Delete button; swipe left again (or tap Delete) → deleted, with Undo
  const dx = useMotionValue(0)
  const open = useRef(false)
  const dragged = useRef(false)
  const delOpacity = useTransform(dx, [-DEL_W, -20, 0], [1, 0.4, 0])
  const settle = (to: number) => {
    open.current = to !== 0
    animate(dx, to, { type: 'spring', stiffness: 500, damping: 40 })
  }
  const remove = () => {
    animate(dx, -window.innerWidth, { duration: 0.2 })
    setTimeout(() => void del(x), 160)
  }
  const onDragEnd = (_: unknown, info: PanInfo) => {
    const far = info.offset.x < -window.innerWidth * 0.45 || info.velocity.x < -900
    if (open.current) {
      if (info.offset.x < -24 || far) remove() // second swipe left → delete
      else settle(info.offset.x > 24 ? 0 : -DEL_W)
    } else if (far) remove() // one long fast swipe also deletes
    else settle(info.offset.x < -DEL_W / 2 ? -DEL_W : 0)
    setTimeout(() => (dragged.current = false), 0)
  }

  return (
    <motion.div
      layout="position"
      className="row-wrap swipe-row"
      initial={{ opacity: 0, x: -12 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, height: 0, transition: { duration: 0.22 } }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
    >
      <motion.button className="swipe-del" style={{ opacity: delOpacity }} onClick={remove} aria-label="Delete transaction" tabIndex={-1}>
        <Icon name="trash" size={20} />
        <span>Delete</span>
      </motion.button>
      <motion.button
        className="row swipe-front"
        style={{ x: dx }}
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: -window.innerWidth, right: 0 }}
        dragElastic={{ left: 0.05, right: 0.1 }}
        dragMomentum={false}
        onDragStart={() => (dragged.current = true)}
        onDragEnd={onDragEnd}
        onClick={() => {
          if (dragged.current) return
          if (open.current) return settle(0)
          openTx({ ...x })
        }}
      >
      <span className="ico" style={{ '--c': c?.color } as React.CSSProperties}>
        {txEmoji(x, d)}
      </span>
      <div className="main">
        <div className="title">{txTitle(x, d)}</div>
        <div className="sub">
          {subBits.join(' · ')}
          {x.photo && ' · 📎'}
          {x.source === 'sms' || x.source === 'email' || x.source === 'share' ? ' · ⚡' : ''}
        </div>
      </div>
      <div className="end" style={{ flexDirection: 'column', alignItems: 'flex-end', gap: 0 }}>
        <Amount
          value={signed}
          cur={false}
          animated={false}
          className={signed > 0 ? 'amt-pos' : signed < 0 ? 'amt-neg' : ''}
        />
        {x.currency && (
          <span className="amt num" style={{ fontSize: 12, color: 'var(--text-3)' }}>
            {x.currency} {x.origAmount}
          </span>
        )}
      </div>
      </motion.button>
    </motion.div>
  )
}

export function AccountPill({ d }: { d: AppData }) {
  const { accountId } = useUI()
  const [open, setOpen] = useState(false)
  const a = accountId !== 'all' ? d.accMap.get(accountId) : undefined
  return (
    <>
      <motion.button whileTap={{ scale: 0.95 }} className="pill-btn" onClick={() => setOpen(true)}>
        <span className="em">{a?.emoji ?? '💼'}</span>
        <span className="lbl">{a?.name ?? 'All accounts'}</span>
        <Icon name="down" size={16} style={{ opacity: 0.5, flexShrink: 0 }} />
      </motion.button>
      <AccountSwitcher d={d} open={open} onClose={() => setOpen(false)} />
    </>
  )
}

const KIND_LABEL: Record<string, string> = { cash: 'Cash', bank: 'Bank / debit', card: 'Credit card', wallet: 'Wallet', savings: 'Savings' }

/** Accounts hub: every balance, switch the view, details, add, count-in-balance */
export function AccountSwitcher({ d, open, onClose }: { d: AppData; open: boolean; onClose: () => void }) {
  const { accountId, setAccountId, push } = useUI()
  const live = d.accounts.filter((a) => !a.archived)
  const total = totalBalance(d.accounts, d.txs)
  const owed = live.filter((a) => a.kind === 'card').reduce((s, a) => s + Math.min(0, accountBalance(a, d.txs)), 0)
  const pick = (id: number | 'all') => {
    setAccountId(id)
    onClose()
  }
  const go = (name: 'accounts' | 'account', params?: Record<string, unknown>) => {
    onClose()
    push(name, params)
  }
  return (
    <Sheet open={open} onClose={onClose} title="Accounts">
      <div className="acc-hub-top">
        <div>
          <div className="muted" style={{ fontSize: 13 }}>My total balance</div>
          <div className="acc-hub-total">
            <Amount value={total} animated={false} />
          </div>
        </div>
        {owed < 0 && (
          <div style={{ textAlign: 'right' }}>
            <div className="muted" style={{ fontSize: 13 }}>Cards to pay</div>
            <div className="acc-hub-owed">
              <Amount value={-owed} animated={false} />
            </div>
          </div>
        )}
      </div>
      <div className="list">
        <button className="row" onClick={() => pick('all')}>
          <span className="ico">💼</span>
          <div className="main">
            <div className="title">All accounts</div>
            <div className="sub">See everything together</div>
          </div>
          <div className="end">{accountId === 'all' && <Icon name="check" style={{ color: 'var(--accent)' }} />}</div>
        </button>
        {live.map((a) => (
          <div key={a.id} className="row acc-hub-row">
            <button className="acc-hub-pick" onClick={() => pick(a.id!)}>
              <span className="ico" style={{ background: `color-mix(in srgb, ${a.color} 22%, transparent)` }}>{a.emoji}</span>
              <div className="main">
                <div className="title">{a.name}</div>
                <div className="sub">
                  {KIND_LABEL[a.kind] ?? a.kind}
                  {a.mask ? ` · ••${a.mask}` : ''}
                  {a.inBalance === false ? ' · not in total' : ''}
                  {d.settings.defaultAccount === a.id ? ' · ⭐ default' : ''}
                </div>
              </div>
              <div className="end">
                <Amount value={accountBalance(a, d.txs)} animated={false} />
                {accountId === a.id && <Icon name="check" style={{ color: 'var(--accent)' }} />}
              </div>
            </button>
            <button className="icon-btn acc-hub-more" onClick={() => go('account', { id: a.id })} aria-label={`${a.name} details`}>
              <Icon name="chev" size={18} />
            </button>
          </div>
        ))}
      </div>
      <div className="grid-2 mt">
        <button className="btn primary block" onClick={() => go('accounts', { add: true })}>
          <Icon name="plus" size={18} /> Add account
        </button>
        <button className="btn block" onClick={() => go('accounts')}>
          <Icon name="edit" size={18} /> Manage
        </button>
      </div>
    </Sheet>
  )
}

/** One-time card: how accounts work (debit vs credit, what counts in the balance) */
export function AccountsTip({ d, onOpen }: { d: AppData; onOpen: () => void }) {
  const [hide, setHide] = useState(false)
  if (hide || d.settings.accountsTipDone) return null
  const done = () => {
    setHide(true)
    void db.settings.put({ key: 'accountsTipDone', value: true })
  }
  return (
    <motion.div className="card glassy acc-tip" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
      <button className="icon-btn acc-tip-x" onClick={done} aria-label="Got it, hide this">
        <Icon name="close" size={16} />
      </button>
      <div className="acc-tip-h">🏦 Set up your accounts</div>
      <ul>
        <li>
          <b>Bank / debit, cash, wallet</b>: your own money. Add each one with what's in it today.
        </li>
        <li>
          <b>Credit card</b>: borrowed money. Add it as a card: what you spend on it counts as spending, but it isn't counted in your total balance.
        </li>
        <li>
          <b>Paying the card bill</b>: add a <b>Transfer</b> from your bank to the card. Turn on "Count as spending" only if you don't log the card's purchases one by one.
        </li>
      </ul>
      <div className="grid-2">
        <button className="btn primary block" onClick={() => (done(), onOpen())}>
          Open accounts
        </button>
        <button className="btn block" onClick={done}>
          Got it
        </button>
      </div>
    </motion.div>
  )
}

export function PrivacyButton() {
  const { privacy, togglePrivacy } = useUI()
  return (
    <motion.button whileTap={{ scale: 0.88 }} className="icon-btn" onClick={togglePrivacy} aria-label={privacy ? 'Show amounts' : 'Hide amounts'} title="Privacy blur (or shake phone)">
      <Icon name={privacy ? 'eyeOff' : 'eye'} />
    </motion.button>
  )
}
