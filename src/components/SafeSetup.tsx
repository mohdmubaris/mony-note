import { AnimatePresence, motion } from 'framer-motion'
import { useState } from 'react'
import { setSetting } from '../db'
import { getCurrency, num } from '../lib/format'
import { DEFAULT_SAFE_PLAN, SAFE_LEVELS, type SafePlan } from '../lib/insights'
import { useUI } from '../store'
import { Icon } from './Icon'
import { Segmented, Sheet } from './ui'

const MODES: { value: SafePlan['mode']; label: string }[] = [
  { value: 'monthly', label: 'This month' },
  { value: 'daily', label: 'Per day' },
  { value: 'auto', label: 'Automatic' },
]

/** One-time, 10-second setup for Safe-to-Spend: how much per month or per day, and how loose. */
export function SafeSetupSheet({ open, onClose, plan }: { open: boolean; onClose: () => void; plan?: Partial<SafePlan> | null }) {
  return (
    <Sheet open={open} onClose={onClose} title="Safe-to-Spend">
      {open && <SafeSetupForm plan={{ ...DEFAULT_SAFE_PLAN, mode: plan?.mode ?? 'monthly', ...(plan ?? {}) }} onClose={onClose} />}
    </Sheet>
  )
}

function SafeSetupForm({ plan, onClose }: { plan: SafePlan; onClose: () => void }) {
  const { toast } = useUI()
  const [mode, setMode] = useState<SafePlan['mode']>(plan.mode)
  const [amount, setAmount] = useState(plan.amount ? String(plan.amount) : '')
  const [level, setLevel] = useState(plan.level)
  const amt = parseFloat(amount) || 0
  const now = new Date()
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const factor = SAFE_LEVELS.find((l) => l.id === level)?.factor ?? 1
  const perDay = mode === 'daily' ? amt * factor : mode === 'monthly' ? (amt * factor) / daysInMonth : 0

  const save = async () => {
    if (mode !== 'auto' && !amt) return toast('Type an amount first', '✏️')
    await setSetting('safePlan', { mode, amount: mode === 'auto' ? undefined : amt, level } satisfies SafePlan)
    await setSetting('safeSetupDone', true)
    toast('Safe-to-Spend is set', '✅')
    onClose()
  }

  return (
    <>
      <p className="muted center" style={{ margin: '0 8px 16px', lineHeight: 1.5 }}>
        Tell us your spending money once. Every day you'll see exactly how much you can spend, and it adjusts by itself when you spend more or less.
      </p>
      <Segmented value={mode} options={MODES} onChange={setMode} />

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={mode} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.16 }} style={{ marginTop: 16 }}>
          {mode === 'auto' ? (
            <div className="card" style={{ background: 'var(--card-2)', lineHeight: 1.5, fontSize: 14.5 }}>
              <b>Worked out from your accounts:</b> money in your spendable accounts − upcoming bills − savings goals, divided by the days left this month.
              <div className="muted" style={{ marginTop: 6 }}>Best when you keep your account balances up to date.</div>
            </div>
          ) : (
            <div className="field">
              <label>{mode === 'monthly' ? 'This month I can spend' : 'Each day I can spend'}</label>
              <div className="safe-amt">
                <span>{getCurrency()}</span>
                <input autoFocus className="input num" inputMode="decimal" placeholder={mode === 'monthly' ? '3000' : '100'} value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} />
              </div>
              <div className="muted" style={{ fontSize: 13, paddingLeft: 4 }}>
                {mode === 'monthly' ? 'Spending money only: groceries, eating out, fun. Leave out rent and bills.' : 'A fixed daily allowance. Unspent money rolls into tomorrow automatically in "This month" mode.'}
              </div>
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      <div className="section-title sm" style={{ margin: '18px 4px 8px' }}>
        Spending level
      </div>
      <div className="safe-levels">
        {SAFE_LEVELS.map((l) => (
          <motion.button key={l.id} whileTap={{ scale: 0.96 }} className={`safe-level${level === l.id ? ' on' : ''}`} onClick={() => setLevel(l.id)}>
            <span className="e">{l.emoji}</span>
            <b>{l.label}</b>
            <span className="h">{l.hint}</span>
          </motion.button>
        ))}
      </div>

      {mode !== 'auto' && amt > 0 && (
        <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="safe-preview">
          You can spend about <b className="num">{getCurrency()} {num(perDay)}</b> a day
        </motion.div>
      )}

      <button className="btn primary block mt" onClick={save}>
        <Icon name="check" /> Save
      </button>
    </>
  )
}
