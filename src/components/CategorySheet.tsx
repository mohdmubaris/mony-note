import { motion } from 'framer-motion'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db } from '../db'
import { useUI } from '../store'
import type { Category } from '../types'
import { Icon } from './Icon'
import { IconLibrary } from './IconLibrary'
import { ColorPick, confirmDialog, Sheet } from './ui'

// handy categories people often add themselves
const IDEAS: Record<'expense' | 'income', [string, string, string][]> = {
  expense: [
    ['Coffee', '☕', '#AC8E68'],
    ['Gym', '🏋️', '#32D74B'],
    ['Subscriptions', '📺', '#5E5CE6'],
    ['Laundry', '🧺', '#64D2FF'],
    ['Parking', '🅿️', '#0A84FF'],
    ['Charity', '🤲', '#30D158'],
    ['Kids', '🧸', '#FF9F0A'],
    ['Haircut', '💈', '#FF375F'],
    ['Taxi', '🚕', '#FFD60A'],
    ['Gaming', '🎮', '#BF5AF2'],
  ],
  income: [
    ['Bonus', '🎉', '#FFD60A'],
    ['Side hustle', '🛠️', '#5E5CE6'],
    ['Cashback', '💳', '#30D158'],
    ['Interest', '🏦', '#0A84FF'],
    ['Allowance', '👛', '#FF9F0A'],
    ['Commission', '🤝', '#64D2FF'],
  ],
}

/** Add / edit a category: name, color and an icon from the library */
export function CategorySheet({ edit, onClose, onCreated }: { edit: Partial<Category> | null; onClose: () => void; onCreated?: (id: number) => void }) {
  const { toast } = useUI()
  const [c, setC] = useState<Partial<Category>>({})
  const [key, setKey] = useState<unknown>(null)
  if (edit !== key) {
    setKey(edit)
    setC({ emoji: '🏷️', color: '#0A84FF', ...edit })
  }
  const have = useLiveQuery(() => db.categories.toArray(), []) ?? []
  const kind = c.kind ?? 'expense'
  const ideas = IDEAS[kind].filter(([n]) => !have.some((x) => !x.archived && x.kind === kind && x.name.toLowerCase() === n.toLowerCase())).slice(0, 8)
  const save = async () => {
    const name = c.name?.trim()
    if (!name) return toast('Type a category name', '✏️')
    if (!c.id) {
      const same = await db.categories.filter((x) => !x.archived && x.kind === (c.kind ?? 'expense') && x.name.toLowerCase() === name.toLowerCase()).count()
      if (same) return toast('That category already exists', '🏷️')
    }
    if (c.id) await db.categories.update(c.id, { name, emoji: c.emoji!, color: c.color! })
    else {
      const id = (await db.categories.add({ name: name.slice(0, 40), emoji: c.emoji!, color: c.color!, kind: c.kind ?? 'expense', order: await db.categories.count() })) as number
      onCreated?.(id)
    }
    toast('Category saved', c.emoji)
    onClose()
  }
  const remove = async () => {
    if (!(await confirmDialog({ title: `Delete "${c.name}"?`, text: 'Existing transactions keep their amount but lose this category.', ok: 'Delete', danger: true }))) return
    await db.categories.update(c.id!, { archived: true })
    onClose()
  }
  return (
    <Sheet
      open={!!edit}
      onClose={onClose}
      full
      title={c.id ? 'Edit category' : c.kind === 'income' ? 'New income category' : 'New category'}
      right={
        <motion.button whileTap={{ scale: 0.88 }} className="icon-btn" style={{ background: 'var(--accent)', color: '#fff' }} onClick={save} aria-label="Save">
          <Icon name="check" />
        </motion.button>
      }
    >
      <div className="hstack" style={{ gap: 12, marginBottom: 12 }}>
        <motion.span key={c.emoji} initial={{ scale: 0.6 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 18 }} className="cat-preview" style={{ background: `color-mix(in srgb, ${c.color} 24%, var(--card-2))`, boxShadow: `0 0 0 2px ${c.color}` }}>
          {c.emoji}
        </motion.span>
        <input autoFocus className="input" placeholder="Category name, e.g. Coffee" value={c.name ?? ''} onChange={(e) => setC((x) => ({ ...x, name: e.target.value }))} onKeyDown={(e) => e.key === 'Enter' && save()} />
      </div>
      {!c.id && !c.name?.trim() && ideas.length > 0 && (
        <div className="sugg" style={{ marginBottom: 12 }}>
          {ideas.map(([name, emoji, color]) => (
            <motion.button key={name} type="button" whileTap={{ scale: 0.92 }} className="sugg-chip" onClick={() => setC((x) => ({ ...x, name, emoji, color }))}>
              {emoji} {name}
            </motion.button>
          ))}
        </div>
      )}
      <div className="mb">
        <ColorPick value={c.color ?? '#0A84FF'} onPick={(color) => setC((x) => ({ ...x, color }))} />
      </div>
      <div className="section-title sm" style={{ margin: '4px 4px 8px' }}>
        Icon
      </div>
      <IconLibrary value={c.emoji} color={c.color} height={360} onPick={(emoji) => setC((x) => ({ ...x, emoji }))} />
      <button className="btn primary block mt" onClick={save}>
        <Icon name="check" /> {c.id ? 'Save' : 'Create category'}
      </button>
      {c.id && (
        <button className="btn danger block mt" onClick={remove}>
          <Icon name="trash" size={18} /> Delete category
        </button>
      )}
    </Sheet>
  )
}
