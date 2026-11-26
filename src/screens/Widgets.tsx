import { AnimatePresence, motion } from 'framer-motion'
import { useMemo, useState } from 'react'
import { Icon } from '../components/Icon'
import { COLORS, confirmDialog, Empty, Screen, Segmented, Sheet, Toggle } from '../components/ui'
import { WidgetView } from '../components/Widget'
import { db } from '../db'
import { computeWidget, defaultConfig, kindOf, WIDGET_KINDS } from '../lib/widgets'
import { useUI, type AppData } from '../store'
import type { WidgetBg, WidgetConfig, WidgetDef, WidgetSize, WidgetType } from '../types'

const SIZE_LABEL: Record<WidgetSize, string> = { small: 'Small', medium: 'Medium', large: 'Large' }
const PREVIEW: Record<WidgetSize, [number, number]> = { small: [158, 158], medium: [330, 158], large: [330, 330] }

/** What tapping a widget opens */
export function useWidgetOpen() {
  const { push, setTab, openTx } = useUI()
  const action = (href: string) => {
    const q = new URLSearchParams(href.replace(/^\?/, ''))
    const type = q.get('new') as WidgetDef['type'] | null
    if (type) {
      openTx({ type: type as never })
      if (q.get('scan')) setTimeout(() => document.querySelector<HTMLInputElement>('input[type=file][accept*="pdf"]')?.click(), 500)
    }
  }
  const open = (w: WidgetDef) => {
    const map: Partial<Record<WidgetType, () => void>> = {
      safe: () => push('safe'),
      balance: () => (w.config.accountId != null ? push('account', { id: w.config.accountId }) : push('accounts')),
      today: () => setTab('tracking'),
      recent: () => setTab('tracking'),
      month: () => push('month'),
      categories: () => setTab('overview'),
      budget: () => setTab('budgets'),
      goal: () => push('goals'),
      bills: () => push('subscriptions'),
      week: () => setTab('tracking'),
      inbox: () => push('inbox'),
      networth: () => push('accounts'),
      streak: () => setTab('tracking'),
      ledger: () => setTab('friends'),
    }
    map[w.type]?.()
  }
  return { open, action }
}

export function WidgetGrid({ d, list, editing, onEdit }: { d: AppData; list: WidgetDef[]; editing?: boolean; onEdit?: (w: WidgetDef) => void }) {
  const { open, action } = useWidgetOpen()
  const move = async (w: WidgetDef, dir: -1 | 1) => {
    const i = list.findIndex((x) => x.id === w.id)
    const j = i + dir
    if (j < 0 || j >= list.length) return
    const other = list[j]
    await db.transaction('rw', db.widgets, async () => {
      await db.widgets.update(w.id!, { order: other.order })
      await db.widgets.update(other.id!, { order: w.order })
    })
  }
  return (
    <div className="wgrid">
      <div className="wgrid-inner">
        <AnimatePresence initial={false}>
          {list.map((w, i) => (
            <motion.div
              layout
              key={w.id}
              className={`wslot wslot-${w.size}`}
              initial={{ opacity: 0, scale: 0.85 }}
              animate={editing ? { opacity: 1, scale: 1, rotate: [-1.1, 1.1, -1.1] } : { opacity: 1, scale: 1, rotate: 0 }}
              exit={{ opacity: 0, scale: 0.6 }}
              transition={editing ? { rotate: { duration: 0.28 + (i % 3) * 0.03, repeat: Infinity, ease: 'easeInOut' }, layout: { type: 'spring', stiffness: 350, damping: 30 } } : { type: 'spring', stiffness: 350, damping: 28 }}
              whileTap={editing ? undefined : { scale: 0.96 }}
              onClick={() => (editing ? onEdit?.(w) : open(w))}
              style={{ cursor: 'pointer' }}
            >
              <WidgetView data={computeWidget(w, d)} size={w.size} config={w.config} onAction={action} editing={editing} />
              {editing && (
                <>
                  <motion.button
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    className="w-del"
                    aria-label="Remove widget"
                    onClick={async (e) => {
                      e.stopPropagation()
                      await db.widgets.delete(w.id!)
                    }}
                  >
                    <Icon name="close" size={14} stroke={3} />
                  </motion.button>
                  <div style={{ position: 'absolute', bottom: 6, right: 6, display: 'flex', gap: 4, zIndex: 3 }}>
                    {i > 0 && (
                      <button className="w-del" style={{ position: 'static' }} aria-label="Move earlier" onClick={(e) => (e.stopPropagation(), move(w, -1))}>
                        <Icon name="back" size={14} stroke={3} />
                      </button>
                    )}
                    {i < list.length - 1 && (
                      <button className="w-del" style={{ position: 'static' }} aria-label="Move later" onClick={(e) => (e.stopPropagation(), move(w, 1))}>
                        <Icon name="chev" size={14} stroke={3} />
                      </button>
                    )}
                  </div>
                </>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  )
}

export function WidgetsScreen({ d }: { d: AppData }) {
  const [editing, setEditing] = useState(false)
  const [gallery, setGallery] = useState(false)
  const [build, setBuild] = useState<WidgetDef | null>(null)
  const { toast } = useUI()

  const starter = async () => {
    const base = d.widgets.length
    const defs: Omit<WidgetDef, 'order'>[] = [
      { type: 'safe', size: 'small', config: defaultConfig('safe'), pinned: true },
      { type: 'quickadd', size: 'small', config: defaultConfig('quickadd'), pinned: true },
      { type: 'month', size: 'medium', config: defaultConfig('month'), pinned: true },
      { type: 'week', size: 'medium', config: { ...defaultConfig('week'), bg: 'glass' }, pinned: false },
      { type: 'categories', size: 'large', config: { ...defaultConfig('categories'), bg: 'card' }, pinned: false },
      { type: 'streak', size: 'small', config: defaultConfig('streak'), pinned: false },
      { type: 'inbox', size: 'small', config: defaultConfig('inbox'), pinned: false },
    ]
    await db.widgets.bulkAdd(defs.map((x, i) => ({ ...x, order: base + i })))
    toast('Starter widgets added', '✨')
  }

  return (
    <Screen
      title="Widgets"
      back
      pushed
      right={
        <>
          {d.widgets.length > 0 && (
            <button className="pill-btn" style={{ padding: '0 16px', color: editing ? 'var(--accent)' : undefined }} onClick={() => setEditing((e) => !e)}>
              {editing ? 'Done' : 'Edit'}
            </button>
          )}
          <motion.button whileTap={{ scale: 0.88 }} className="icon-btn" onClick={() => setGallery(true)} aria-label="Add widget">
            <Icon name="plus" />
          </motion.button>
        </>
      }
    >
      {d.widgets.length === 0 ? (
        <Empty
          emoji="🧩"
          title="Build your money home screen"
          text="Create widgets for safe-to-spend, budgets, goals, quick add and more. Pick sizes, colors and styles."
          action={
            <div className="vstack" style={{ alignItems: 'center' }}>
              <button className="btn primary" onClick={() => setGallery(true)}>
                <Icon name="plus" /> Create a widget
              </button>
              <button className="btn" onClick={starter}>
                ✨ Add starter pack
              </button>
            </div>
          }
        />
      ) : (
        <>
          <p className="muted" style={{ margin: '-6px 6px 16px', fontSize: 14 }}>
            {editing ? 'Tap a widget to customize. Use the arrows to move it.' : 'Tap a widget to open it. Tap Edit to customize or rearrange.'}
          </p>
          <WidgetGrid d={d} list={d.widgets} editing={editing} onEdit={setBuild} />
        </>
      )}

      <div className="card mt" style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
        <span style={{ fontSize: 28 }}>📱</span>
        <div>
          <b>On your phone & computer home screen</b>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.5 }}>
            With the Mony Note iPhone, Android and Windows apps, long-press your home screen → Widgets → Mony Note and pick any widget you designed here. They stay in sync automatically.
          </p>
        </div>
      </div>

      <Sheet open={gallery} onClose={() => setGallery(false)} title="Add a widget" full>
        <Gallery
          d={d}
          onPick={(type, size) => {
            setGallery(false)
            setBuild({ type, size, config: defaultConfig(type), order: d.widgets.length, pinned: true })
          }}
        />
      </Sheet>
      <Sheet open={!!build} onClose={() => setBuild(null)} title={build?.id ? 'Customize widget' : 'New widget'} full>
        {build && <Builder key={build.id ?? 'new-' + build.type} d={d} initial={build} onDone={() => setBuild(null)} />}
      </Sheet>
    </Screen>
  )
}

function Gallery({ d, onPick }: { d: AppData; onPick: (t: WidgetType, s: WidgetSize) => void }) {
  return (
    <div className="vstack" style={{ gap: 22 }}>
      {WIDGET_KINDS.map((k, i) => {
        const size = k.sizes.includes('medium') ? 'medium' : k.sizes[0]
        const w: WidgetDef = { type: k.type, size, config: defaultConfig(k.type), order: 0, pinned: false }
        const [pw, ph] = PREVIEW[size]
        return (
          <motion.div key={k.type} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04 }}>
            <div className="hstack" style={{ justifyContent: 'space-between', marginBottom: 8, gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700 }}>
                  {k.emoji} {k.name}
                </div>
                <div className="muted" style={{ fontSize: 13.5 }}>
                  {k.desc} · {k.sizes.map((s) => SIZE_LABEL[s]).join(', ')}
                </div>
              </div>
              <button className="btn primary sm" onClick={() => onPick(k.type, size)}>
                Add
              </button>
            </div>
            <motion.button whileTap={{ scale: 0.97 }} className="wprev" style={{ width: Math.min(pw, 330), height: ph * (Math.min(pw, 330) / pw), display: 'block' }} onClick={() => onPick(k.type, size)}>
              <WidgetView data={computeWidget(w, d)} size={size} config={w.config} editing />
            </motion.button>
          </motion.div>
        )
      })}
    </div>
  )
}

const BGS: { v: WidgetBg; label: string }[] = [
  { v: 'gradient', label: 'Gradient' },
  { v: 'solid', label: 'Solid' },
  { v: 'glass', label: 'Glass' },
  { v: 'card', label: 'Plain' },
]
const EXTRA_COLORS = ['#FF2D55', '#FF6B35', '#1C1C1E', '#E5E5EA', '#A2845E', '#00C7BE']

function Builder({ d, initial, onDone }: { d: AppData; initial: WidgetDef; onDone: () => void }) {
  const { toast } = useUI()
  const [w, setW] = useState<WidgetDef>(initial)
  const k = kindOf(w.type)
  const set = (c: Partial<WidgetConfig>) => setW((x) => ({ ...x, config: { ...x.config, ...c } }))
  const data = useMemo(() => computeWidget(w, d), [w, d])
  const [pw, ph] = PREVIEW[w.size]

  const save = async () => {
    if (w.id) await db.widgets.update(w.id, { ...w })
    else await db.widgets.add({ ...w, order: d.widgets.length ? Math.max(...d.widgets.map((x) => x.order)) + 1 : 0 })
    toast(w.id ? 'Widget updated' : 'Widget added', '🧩')
    onDone()
  }

  return (
    <>
      {/* live preview */}
      <div style={{ display: 'grid', placeItems: 'center', padding: '10px 0 22px', borderRadius: 24, marginBottom: 16, background: 'radial-gradient(circle at 20% 20%, color-mix(in srgb, var(--blob-2) 35%, transparent), transparent 60%), radial-gradient(circle at 80% 80%, color-mix(in srgb, var(--blob-1) 35%, transparent), transparent 60%), var(--card-2)' }}>
        <motion.div key={w.size} className="wprev" initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 24 }} style={{ width: Math.min(pw, 300), height: ph * (Math.min(pw, 300) / pw), marginTop: 12 }}>
          <WidgetView data={data} size={w.size} config={w.config} editing />
        </motion.div>
      </div>

      {k.sizes.length > 1 && (
        <div className="field">
          <label>Size</label>
          <Segmented value={w.size} onChange={(size) => setW({ ...w, size })} options={k.sizes.map((s) => ({ value: s, label: SIZE_LABEL[s] }))} />
        </div>
      )}
      <div className="field">
        <label>Title</label>
        <input className="input" placeholder={k.name} value={w.title ?? ''} maxLength={28} onChange={(e) => setW({ ...w, title: e.target.value || undefined })} />
      </div>

      {k.options.includes('account') && (
        <div className="field">
          <label>Account</label>
          <div className="chips">
            <button className={`chip${w.config.accountId == null ? ' on' : ''}`} onClick={() => set({ accountId: undefined })}>
              💼 All
            </button>
            {d.accounts
              .filter((a) => !a.archived)
              .map((a) => (
                <button key={a.id} className={`chip${w.config.accountId === a.id ? ' on' : ''}`} onClick={() => set({ accountId: a.id })}>
                  {a.emoji} {a.name}
                </button>
              ))}
          </div>
        </div>
      )}
      {k.options.includes('period') && (
        <div className="field">
          <label>Period</label>
          <Segmented
            value={w.config.period ?? 'month'}
            onChange={(period) => set({ period })}
            options={[
              { value: 'today', label: 'Today' },
              { value: 'week', label: 'Week' },
              { value: 'month', label: 'Month' },
              { value: 'year', label: 'Year' },
            ]}
          />
        </div>
      )}
      {k.options.includes('budget') && (
        <div className="field">
          <label>Budget</label>
          <div className="chips">
            {d.budgets.map((b) => (
              <button key={b.id} className={`chip${(w.config.budgetId ?? d.budgets[0]?.id) === b.id ? ' on' : ''}`} onClick={() => set({ budgetId: b.id })}>
                {b.emoji} {b.name}
              </button>
            ))}
            {!d.budgets.length && <span className="muted">Create a budget in the Budgets tab first.</span>}
          </div>
        </div>
      )}
      {k.options.includes('goal') && (
        <div className="field">
          <label>Saving goal</label>
          <div className="chips">
            {d.goals.map((g) => (
              <button key={g.id} className={`chip${(w.config.goalId ?? d.goals[0]?.id) === g.id ? ' on' : ''}`} onClick={() => set({ goalId: g.id })}>
                {g.emoji} {g.name}
              </button>
            ))}
            {!d.goals.length && <span className="muted">Create a goal in More → Saving Goals first.</span>}
          </div>
        </div>
      )}

      <div className="field">
        <label>Style</label>
        <Segmented value={w.config.bg} onChange={(bg) => set({ bg })} options={BGS.map((b) => ({ value: b.v, label: b.label }))} />
      </div>
      <div className="field">
        <label>Color</label>
        <div className="hstack wrap" style={{ gap: 10 }}>
          {[...COLORS, ...EXTRA_COLORS].map((c) => (
            <motion.button
              key={c}
              whileTap={{ scale: 0.85 }}
              onClick={() => set({ color: c })}
              aria-label={c}
              style={{ width: 32, height: 32, borderRadius: '50%', background: c, boxShadow: w.config.color === c ? `0 0 0 3px var(--bg), 0 0 0 5px ${c}` : 'inset 0 0 0 1px rgba(0,0,0,.12)' }}
            />
          ))}
          <label style={{ width: 32, height: 32, borderRadius: '50%', overflow: 'hidden', background: 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)', cursor: 'pointer', position: 'relative' }} title="Custom color">
            <input type="color" value={w.config.color} onChange={(e) => set({ color: e.target.value })} style={{ opacity: 0, position: 'absolute', inset: 0, cursor: 'pointer' }} />
          </label>
        </div>
      </div>

      <div className="list mb">
        <div className="row">
          <div className="main">
            <div className="title">Hide amounts</div>
            <div className="sub">Show ••••• on the widget (privacy)</div>
          </div>
          <Toggle on={!!w.config.hideAmounts} onChange={(hideAmounts) => set({ hideAmounts })} />
        </div>
        <div className="row">
          <div className="main">
            <div className="title">Short numbers</div>
            <div className="sub">12.5K instead of 12,500</div>
          </div>
          <Toggle on={!!w.config.compact} onChange={(compact) => set({ compact })} />
        </div>
        <div className="row">
          <div className="main">
            <div className="title">Show on Overview</div>
            <div className="sub">Pin to the top of your Overview tab</div>
          </div>
          <Toggle on={w.pinned} onChange={(pinned) => setW({ ...w, pinned })} />
        </div>
      </div>

      <button className="btn primary block" onClick={save}>
        <Icon name="check" /> {w.id ? 'Save widget' : 'Add widget'}
      </button>
      {w.id && (
        <button
          className="btn danger block mt"
          onClick={async () => {
            if (!(await confirmDialog({ title: 'Remove this widget?', ok: 'Remove', danger: true }))) return
            await db.widgets.delete(w.id!)
            onDone()
          }}
        >
          <Icon name="trash" size={18} /> Remove widget
        </button>
      )}
    </>
  )
}
