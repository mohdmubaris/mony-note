import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { Icon } from '../components/Icon'
import { COLORS, confirmDialog, Empty, Screen, Segmented, Sheet, Toggle } from '../components/ui'
import { WidgetView } from '../components/Widget'
import { db } from '../db'
import { computeWidget, defaultConfig, kindOf, WIDGET_KINDS } from '../lib/widgets'
import { useUI, type AppData } from '../store'
import type { WidgetBg, WidgetConfig, WidgetDef, WidgetPlace, WidgetSize, WidgetType } from '../types'
import { pinPhoneWidget } from '../lib/nativeCapture'

/** where a widget can live inside the app */
export const PLACES: { v: 'overview' | WidgetPlace; label: string }[] = [
  { v: 'overview', label: '📊 Overview' },
  { v: 'tracking', label: '💸 Tracking' },
  { v: 'budgets', label: '🎯 Budgets' },
  { v: 'friends', label: '🤝 Friends' },
]
const isOn = (w: WidgetDef, p: 'overview' | WidgetPlace) => (p === 'overview' ? w.pinned : !!w.places?.includes(p))
const withPlace = (w: WidgetDef, p: 'overview' | WidgetPlace, on: boolean): Partial<WidgetDef> =>
  p === 'overview' ? { pinned: on } : { places: on ? [...new Set([...(w.places ?? []), p])] : (w.places ?? []).filter((x) => x !== p) }

/** asks first, then deletes (from every screen and the phone) */
export async function deleteWidget(w: WidgetDef) {
  if (!(await confirmDialog({ title: 'Delete this widget?', text: 'It disappears from every screen and from your phone home screen.', ok: 'Delete', danger: true }))) return false
  await db.widgets.delete(w.id!)
  return true
}

/** "Add to home screen": Android places it for you; iPhone needs a long-press on the home screen */
export function usePhonePin() {
  const { toast } = useUI()
  const [howTo, setHowTo] = useState<null | 'ios' | 'web'>(null)
  const pin = async (w: WidgetDef) => {
    const plat = Capacitor.getPlatform()
    if (plat === 'android') {
      const r = await pinPhoneWidget(w.id!)
      if (r.ok) toast('Tap “Add” to place it on your home screen', '📱')
      else toast('Long-press your home screen → Widgets → Mony Note → “My widget”', '📱')
    } else setHowTo(plat === 'ios' ? 'ios' : 'web')
  }
  const sheet = (
    <Sheet open={!!howTo} onClose={() => setHowTo(null)} title="Put it on your home screen">
      {howTo === 'ios' ? (
        <ol className="howto">
          <li>Go to your iPhone home screen and <b>long-press</b> an empty spot until the apps jiggle.</li>
          <li>
            Tap <b>Edit</b> (top-left) → <b>Add Widget</b> → search <b>Mony Note</b>.
          </li>
          <li>
            Swipe to <b>My widget</b>, choose a size, tap <b>Add Widget</b>.
          </li>
          <li>
            Long-press the new widget → <b>Edit Widget</b> → pick which of your widgets to show.
          </li>
        </ol>
      ) : (
        <p className="muted">
          Install the Mony Note app on your iPhone or Android phone. Your widgets sync there automatically — then long-press the home screen → Widgets → Mony Note → <b>My widget</b>.
        </p>
      )}
      <button className="btn primary block mt" onClick={() => setHowTo(null)}>
        Got it
      </button>
    </Sheet>
  )
  return { pin, sheet }
}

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

/** a tap on "My widget" on the phone home screen opens the matching screen */
export function useOpenWidgetFromPhone(d: AppData) {
  const { open } = useWidgetOpen()
  const ref = useRef(d.widgets)
  ref.current = d.widgets
  useEffect(() => {
    const h = (e: Event) => {
      const w = ref.current.find((x) => x.id === (e as CustomEvent<number>).detail)
      if (w) open(w)
    }
    window.addEventListener('mony-open-widget', h)
    return () => window.removeEventListener('mony-open-widget', h)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}

export function WidgetGrid({ d, list, editing, onEdit }: { d: AppData; list: WidgetDef[]; editing?: boolean; onEdit?: (w: WidgetDef) => void }) {
  const { open, action } = useWidgetOpen()
  const { push, toast } = useUI()
  const [menu, setMenu] = useState<WidgetDef | null>(null)
  const press = useRef<{ t?: ReturnType<typeof setTimeout>; fired?: boolean }>({})
  const phone = usePhonePin()
  const startPress = (w: WidgetDef) => {
    press.current.fired = false
    clearTimeout(press.current.t)
    press.current.t = setTimeout(() => {
      press.current.fired = true
      if ('vibrate' in navigator) navigator.vibrate?.(15)
      setMenu(w)
    }, 480)
  }
  const endPress = () => clearTimeout(press.current.t)
  const live = menu ? (d.widgets.find((x) => x.id === menu.id) ?? null) : null
  // drag to rearrange (in Edit mode, or after "Rearrange" from the long-press menu)
  const [arranging, setArranging] = useState(false)
  const edit = editing || arranging
  const [over, setOver] = useState<number | null>(null)
  const dragged = useRef(false)
  const targetAt = (x: number, y: number, self: number) => {
    for (const el of document.elementsFromPoint(x, y)) {
      const slot = (el as HTMLElement).closest?.('[data-wid]') as HTMLElement | null
      const id = slot ? Number(slot.dataset.wid) : NaN
      if (slot && id !== self) return id
    }
    return null
  }
  const pointOf = (e: MouseEvent | TouchEvent | PointerEvent, info: { point: { x: number; y: number } }) => {
    const p = 'changedTouches' in e && e.changedTouches.length ? e.changedTouches[0] : (e as MouseEvent)
    return p && 'clientX' in p ? { x: p.clientX, y: p.clientY } : { x: info.point.x - window.scrollX, y: info.point.y - window.scrollY }
  }
  const drop = async (w: WidgetDef, targetId: number | null) => {
    setOver(null)
    if (targetId == null) return
    // reorder every widget (one shared order, so it stays the same on all screens)
    const all = [...d.widgets].sort((x, y) => x.order - y.order)
    const from = all.findIndex((x) => x.id === w.id)
    const to = all.findIndex((x) => x.id === targetId)
    if (from < 0 || to < 0) return
    const [m] = all.splice(from, 1)
    all.splice(to, 0, m)
    await db.transaction('rw', db.widgets, async () => {
      for (let i = 0; i < all.length; i++) if (all[i].order !== i) await db.widgets.update(all[i].id!, { order: i })
    })
    if ('vibrate' in navigator) navigator.vibrate?.(10)
  }
  return (
    <div className="wgrid">
      <AnimatePresence>
        {arranging && (
          <motion.div className="w-arrange-bar" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}>
            <span>✋ Drag widgets to move them</span>
            <button className="btn primary sm" onClick={() => setArranging(false)}>
              Done
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="wgrid-inner">
        <AnimatePresence initial={false}>
          {list.map((w, i) => (
            <motion.div
              layout
              key={w.id}
              data-wid={w.id}
              className={`wslot wslot-${w.size}${over === w.id ? ' drop-target' : ''}`}
              initial={{ opacity: 0, scale: 0.85 }}
              animate={edit ? { opacity: 1, scale: 1, rotate: [-1.1, 1.1, -1.1] } : { opacity: 1, scale: 1, rotate: 0 }}
              exit={{ opacity: 0, scale: 0.6 }}
              transition={edit ? { rotate: { duration: 0.28 + (i % 3) * 0.03, repeat: Infinity, ease: 'easeInOut' }, layout: { type: 'spring', stiffness: 350, damping: 30 } } : { type: 'spring', stiffness: 350, damping: 28 }}
              whileTap={edit ? undefined : { scale: 0.96 }}
              drag={edit}
              dragSnapToOrigin
              dragElastic={0.9}
              dragMomentum={false}
              whileDrag={{ scale: 1.07, zIndex: 20, rotate: 0, boxShadow: '0 18px 40px rgba(0,0,0,.45)' }}
              onDragStart={() => (dragged.current = true)}
              onDrag={(e, info) => {
                const p = pointOf(e as PointerEvent, info)
                const id = targetAt(p.x, p.y, w.id!)
                if (id !== over) setOver(id)
              }}
              onDragEnd={(e, info) => {
                const p = pointOf(e as PointerEvent, info)
                drop(w, targetAt(p.x, p.y, w.id!))
                setTimeout(() => (dragged.current = false), 60)
              }}
              onPointerDown={() => !edit && startPress(w)}
              onPointerUp={endPress}
              onPointerLeave={endPress}
              onPointerCancel={endPress}
              onContextMenu={(e) => {
                if (edit) return
                e.preventDefault()
                setMenu(w)
              }}
              onClick={() => {
                if (press.current.fired) return void (press.current.fired = false)
                if (dragged.current) return
                if (editing) onEdit?.(w)
                else if (!arranging) open(w)
              }}
              style={{ cursor: edit ? 'grab' : 'pointer', touchAction: edit ? 'none' : undefined, position: 'relative' }}
            >
              <WidgetView data={computeWidget(w, d)} size={w.size} config={w.config} onAction={action} editing={edit} />
              {edit && (
                <motion.button
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  className="w-del"
                  aria-label="Delete widget"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={async (e) => {
                    e.stopPropagation()
                    if (await deleteWidget(w)) toast('Widget deleted', '🗑️')
                  }}
                >
                  <Icon name="close" size={14} stroke={3} />
                </motion.button>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      {/* long-press (or right-click) menu */}
      <Sheet open={!!live} onClose={() => setMenu(null)} title={live ? computeWidget(live, d).title : ''}>
        {live && (
          <>
            <div className="list">
              <div className="row" role="button" onClick={() => (setMenu(null), onEdit ? onEdit(live) : push('widgets'))}>
                <span className="tone-e">✏️</span>
                <div className="main">
                  <div className="title">Customize</div>
                </div>
              </div>
              <div className="row" role="button" onClick={() => (setMenu(null), setArranging(true))}>
                <span className="tone-e">✋</span>
                <div className="main">
                  <div className="title">Rearrange</div>
                  <div className="sub">Drag widgets where you want them</div>
                </div>
              </div>
              <div className="row" role="button" onClick={() => (setMenu(null), phone.pin(live))}>
                <span className="tone-e">📱</span>
                <div className="main">
                  <div className="title">Add to phone home screen</div>
                </div>
              </div>
            </div>
            <div className="section-title sm">Show on</div>
            <div className="chips">
              {PLACES.map((p) => (
                <button key={p.v} className={`chip${isOn(live, p.v) ? ' on' : ''}`} onClick={() => db.widgets.update(live.id!, withPlace(live, p.v, !isOn(live, p.v)))}>
                  {p.label}
                </button>
              ))}
            </div>
            <button
              className="btn danger block mt"
              onClick={async () => {
                if (await deleteWidget(live)) {
                  setMenu(null)
                  toast('Widget deleted', '🗑️')
                }
              }}
            >
              <Icon name="trash" size={18} /> Delete widget
            </button>
          </>
        )}
      </Sheet>
      {phone.sheet}
    </div>
  )
}

/** your widgets on a tab (Tracking, Budgets, Friends) — long-press one to move or delete it */
export function ScreenWidgets({ d, place }: { d: AppData; place: WidgetPlace }) {
  const list = d.widgets.filter((w) => w.places?.includes(place))
  if (!list.length) return null
  return (
    <div className="screen-widgets">
      <WidgetGrid d={d} list={list} />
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
            {editing ? 'Drag to move · tap to customize · ✕ to delete.' : 'Tap to open · long-press to delete, show it on another screen or add it to your phone · Edit to rearrange.'}
          </p>
          <WidgetGrid d={d} list={d.widgets} editing={editing} onEdit={setBuild} />
        </>
      )}

      <div className="card mt" style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
        <span style={{ fontSize: 28 }}>📱</span>
        <div>
          <b>On your phone & computer home screen</b>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.5 }}>
            Every widget you design here can go on your phone: long-press your home screen → Widgets → Mony Note → <b>My widget</b>, then pick which one. On Android, “Add to phone home screen” places it for you.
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
  const phone = usePhonePin()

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
      </div>
      <div className="field">
        <label>Show on these screens</label>
        <div className="chips">
          {PLACES.map((p) => (
            <button key={p.v} className={`chip${isOn(w, p.v) ? ' on' : ''}`} onClick={() => setW({ ...w, ...withPlace(w, p.v, !isOn(w, p.v)) })}>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <button className="btn primary block" onClick={save}>
        <Icon name="check" /> {w.id ? 'Save widget' : 'Add widget'}
      </button>
      {w.id && (
        <button
          className="btn block mt"
          onClick={async () => {
            await db.widgets.update(w.id!, { ...w })
            phone.pin(w)
          }}
        >
          📱 Add to phone home screen
        </button>
      )}
      {phone.sheet}
      {w.id && (
        <button
          className="btn danger block mt"
          onClick={async () => {
            if (!(await deleteWidget(w))) return
            toast('Widget deleted', '🗑️')
            onDone()
          }}
        >
          <Icon name="trash" size={18} /> Delete widget
        </button>
      )}
    </>
  )
}
