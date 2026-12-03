import { motion } from 'framer-motion'
import { useState } from 'react'
import { db } from '../db'
import { getCurrency } from '../lib/format'
import { useUI } from '../store'
import type { Goal } from '../types'
import { Icon } from './Icon'
import { IconLibrary } from './IconLibrary'
import { ColorPick, confirmDialog, Sheet } from './ui'

const GOAL_IDEAS: [string, string, string][] = [
  ['Emergency fund', '🛟', '#30D158'],
  ['New phone', '📱', '#0A84FF'],
  ['Car', '🚗', '#FF453A'],
  ['Vacation', '🏖️', '#64D2FF'],
  ['Hajj / Umrah', '🕋', '#AC8E68'],
  ['Wedding', '💍', '#FF6482'],
  ['Home deposit', '🏠', '#BF5AF2'],
  ['Education', '🎓', '#5E5CE6'],
]

/** Create / edit a saving goal (used in More → Saving Goals and right inside "New transaction") */
export function GoalSheet({ edit, onClose, onCreated }: { edit: Partial<Goal> | null; onClose: () => void; onCreated?: (id: number) => void }) {
  const { toast } = useUI()
  const [g, setG] = useState<Partial<Goal>>({})
  const [key, setKey] = useState<unknown>(null)
  if (edit !== key) {
    setKey(edit)
    setG({ emoji: '🎯', color: '#BF5AF2', ...edit })
  }
  const save = async () => {
    const target = Number(g.target)
    if (!g.name?.trim() || !target) return toast('Add a name and a target amount', '✏️')
    const row = { name: g.name.trim().slice(0, 60), emoji: g.emoji!, color: g.color!, target, deadline: g.deadline || undefined, done: g.done }
    if (g.id) await db.goals.update(g.id, row)
    else {
      const id = (await db.goals.add({ ...row, createdAt: Date.now() })) as number
      onCreated?.(id)
    }
    toast('Goal saved', g.emoji)
    onClose()
  }
  const remove = async () => {
    if (!(await confirmDialog({ title: 'Delete goal?', text: 'Saving transactions stay in your history.', ok: 'Delete', danger: true }))) return
    await db.goals.delete(g.id!)
    onClose()
  }
  return (
    <Sheet open={!!edit} onClose={onClose} title={g.id ? 'Edit goal' : 'New saving goal'} full>
      <div className="hstack" style={{ gap: 12, marginBottom: 14 }}>
        <motion.span key={g.emoji} initial={{ scale: 0.6 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 18 }} className="cat-preview" style={{ background: `color-mix(in srgb, ${g.color} 24%, var(--card-2))`, boxShadow: `0 0 0 2px ${g.color}` }}>
          {g.emoji}
        </motion.span>
        <input autoFocus={!g.id} className="input" placeholder="Goal name, e.g. New iPhone, Hajj, Car" value={g.name ?? ''} onChange={(e) => setG((x) => ({ ...x, name: e.target.value }))} />
      </div>
      <button type="button" className="chip" style={{ marginBottom: 12 }} onClick={() => document.getElementById('goal-icons')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
        {g.emoji} Change icon
      </button>
      {!g.id && !g.name?.trim() && (
        <div className="sugg" style={{ marginBottom: 12 }}>
          {GOAL_IDEAS.map(([name, emoji, color]) => (
            <motion.button key={name} type="button" whileTap={{ scale: 0.92 }} className="sugg-chip" onClick={() => setG((x) => ({ ...x, name, emoji, color }))}>
              {emoji} {name}
            </motion.button>
          ))}
        </div>
      )}
      <div className="grid-2">
        <div className="field">
          <label>Target ({getCurrency()})</label>
          <input className="input num" inputMode="decimal" placeholder="5000" value={g.target ?? ''} onChange={(e) => setG((x) => ({ ...x, target: e.target.value.replace(/[^0-9.]/g, '') as never }))} />
        </div>
        <div className="field">
          <label>By (optional)</label>
          <input className="input" type="date" value={g.deadline ?? ''} onChange={(e) => setG((x) => ({ ...x, deadline: e.target.value }))} />
        </div>
      </div>
      <div className="field">
        <label>Color</label>
        <ColorPick value={g.color!} onPick={(color) => setG((x) => ({ ...x, color }))} />
      </div>
      <div id="goal-icons" className="section-title sm" style={{ margin: '4px 4px 8px' }}>
        Icon
      </div>
      <IconLibrary value={g.emoji} color={g.color} height={300} onPick={(emoji) => setG((x) => ({ ...x, emoji }))} />
      <button className="btn primary block mt" onClick={save}>
        <Icon name="check" /> {g.id ? 'Save goal' : 'Create goal'}
      </button>
      {g.id && (
        <button className="btn danger block mt" onClick={remove}>
          <Icon name="trash" size={18} /> Delete goal
        </button>
      )}
    </Sheet>
  )
}
