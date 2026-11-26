import { motion } from 'framer-motion'
import { useState } from 'react'
import { accountBalance } from '../lib/insights'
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

export function TxRow({ x, d, accountId }: { x: Transaction; d: AppData; accountId?: number }) {
  const { openTx } = useUI()
  const c = x.categoryId != null ? d.catMap.get(x.categoryId) : undefined
  const signed = signedAmount(x, accountId)
  const subBits = [
    x.note && c ? c.name : null,
    x.type !== 'expense' && x.type !== 'income' ? TYPE_META[x.type].label : null,
    d.accounts.length > 1 && x.type !== 'transfer' ? d.accMap.get(x.accountId)?.name : null,
    prettyTime(x.date),
  ].filter(Boolean)
  return (
    <motion.button
      layout="position"
      className="row"
      onClick={() => openTx({ ...x })}
      initial={{ opacity: 0, x: -12 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 40, height: 0, minHeight: 0, paddingTop: 0, paddingBottom: 0 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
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

export function AccountSwitcher({ d, open, onClose }: { d: AppData; open: boolean; onClose: () => void }) {
  const { accountId, setAccountId, push } = useUI()
  const total = d.accounts.filter((a) => !a.archived).reduce((s, a) => s + accountBalance(a, d.txs), 0)
  const pick = (id: number | 'all') => {
    setAccountId(id)
    onClose()
  }
  return (
    <Sheet open={open} onClose={onClose} title="Accounts">
      <div className="list">
        <button className="row" onClick={() => pick('all')}>
          <span className="ico">💼</span>
          <div className="main">
            <div className="title">All accounts</div>
            <div className="sub">Combined view</div>
          </div>
          <div className="end">
            <Amount value={total} animated={false} />
            {accountId === 'all' && <Icon name="check" style={{ color: 'var(--accent)' }} />}
          </div>
        </button>
        {d.accounts
          .filter((a) => !a.archived)
          .map((a) => (
            <button key={a.id} className="row" onClick={() => pick(a.id!)}>
              <span className="ico">{a.emoji}</span>
              <div className="main">
                <div className="title">{a.name}</div>
                <div className="sub">
                  {a.kind[0].toUpperCase() + a.kind.slice(1)}
                  {a.mask ? ` ·••${a.mask}` : ''}
                </div>
              </div>
              <div className="end">
                <Amount value={accountBalance(a, d.txs)} animated={false} />
                {accountId === a.id && <Icon name="check" style={{ color: 'var(--accent)' }} />}
              </div>
            </button>
          ))}
      </div>
      <button
        className="btn block mt"
        onClick={() => {
          onClose()
          push('accounts')
        }}
      >
        <Icon name="edit" size={18} /> Manage accounts
      </button>
    </Sheet>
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
