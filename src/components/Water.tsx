import { useLiveQuery } from 'dexie-react-hooks'
import { AnimatePresence, motion } from 'framer-motion'
import { useMemo, useRef, useState } from 'react'
import { db } from '../db'
import { askNotifications } from '../lib/permissions'
import { drink, fmtWater, pace, saveWater, scheduleWaterReminders, streak, suggestGoal, toMl, todayLogs, total, undoLast, waterSettings, waterTip, week } from '../lib/water'
import { useUI, type AppData } from '../store'
import type { WaterSettings } from '../types'
import { Icon } from './Icon'
import { Segmented, Sheet, Toggle } from './ui'

const SIZE_META: Record<number, string> = { 150: '🥃', 200: '🥛', 250: '🥛', 300: '🥤', 330: '🥫', 350: '☕', 400: '🥤', 500: '🍶', 750: '🧴', 1000: '🫙' }
const sizeIcon = (ml: number) => SIZE_META[ml] ?? '💧'

/** logs of the last 8 days (enough for today, the week chart and the streak start) */
export function useWater() {
  return useLiveQuery(() => db.water.where('at').above(Date.now() - 60 * 864e5).toArray(), []) ?? []
}

export const openWater = () => window.dispatchEvent(new Event('mony-water'))

/** Animated glass with a moving water surface */
export function Glass({ pct, size = 56 }: { pct: number; size?: number }) {
  const p = Math.max(0, Math.min(1, pct))
  return (
    <div className="wglass" style={{ width: size, height: size * 1.2 }}>
      <motion.div className="wglass-fill" initial={{ height: 0 }} animate={{ height: `${Math.max(p * 100, p > 0 ? 8 : 0)}%` }} transition={{ type: 'spring', stiffness: 80, damping: 16 }}>
        <span className="wglass-wave" />
        <span className="wglass-wave b" />
      </motion.div>
      <i className="wglass-shine" />
    </div>
  )
}

/** Header button next to the 👁 eye: a water drop that fills up through the day */
export function WaterButton({ d }: { d: AppData }) {
  const logs = useWater()
  const w = waterSettings(d.settings)
  if (!w.show) return null
  const pct = Math.min(1, total(todayLogs(logs)) / w.goal)
  const R = 15
  const C = 2 * Math.PI * R
  return (
    <motion.button whileTap={{ scale: 0.88 }} className="icon-btn water-btn" onClick={openWater} aria-label={`Water: ${Math.round(pct * 100)}% of today's goal`} title="Water tracker">
      <svg viewBox="0 0 36 36" className="water-ring" aria-hidden="true">
        <circle cx="18" cy="18" r={R} className="track" />
        <motion.circle cx="18" cy="18" r={R} strokeDasharray={C} initial={{ strokeDashoffset: C }} animate={{ strokeDashoffset: C * (1 - pct) }} transition={{ type: 'spring', stiffness: 70, damping: 16 }} />
      </svg>
      <span className="water-drop">{pct >= 1 ? '✅' : '💧'}</span>
    </motion.button>
  )
}

/** Slim water row on Tracking: tiny animated glass · progress · quick "+" buttons (tap the row → tracker) */
export function WaterBar({ d }: { d: AppData }) {
  const { toast } = useUI()
  const logs = useWater()
  const w = waterSettings(d.settings)
  const [splash, setSplash] = useState(0)
  if (!w.show) return null
  const drunk = total(todayLogs(logs))
  const pct = Math.min(1, drunk / w.goal)
  const add = async (ml: number, e: React.MouseEvent) => {
    e.stopPropagation()
    await drink(ml)
    setSplash((x) => x + 1)
    if ('vibrate' in navigator) navigator.vibrate?.(10)
    if (drunk < w.goal && drunk + ml >= w.goal) toast('Daily water goal reached! 🎉', '💧')
  }
  return (
    <motion.div className="wbar" role="button" tabIndex={0} onClick={openWater} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} aria-label="Open water tracker">
      <span className="wbar-glass">
        <Glass pct={pct} size={20} />
        <AnimatePresence>
          {splash > 0 && (
            <motion.span key={splash} className="wbar-drop" initial={{ opacity: 1, y: -14, scale: 0.7 }} animate={{ opacity: 0, y: 4, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6, ease: 'easeIn' }}>
              💧
            </motion.span>
          )}
        </AnimatePresence>
      </span>
      <span className="wbar-mid">
        <span className="wbar-txt">
          <b>{fmtWater(drunk, w.unit)}</b> / {fmtWater(w.goal, w.unit)}
          {pct >= 1 && ' 🎉'}
        </span>
        <span className="wbar-track">
          <motion.i initial={{ width: 0 }} animate={{ width: `${pct * 100}%` }} transition={{ type: 'spring', stiffness: 80, damping: 18 }} />
        </span>
      </span>
      {w.sizes.slice(0, 2).map((ml) => (
        <motion.button key={ml} type="button" whileTap={{ scale: 0.85 }} className="wbar-add" onClick={(e) => add(ml, e)} aria-label={`Add ${fmtWater(ml, w.unit)}`}>
          +{fmtWater(ml, w.unit, true)}
        </motion.button>
      ))}
    </motion.div>
  )
}

/** Shown once, after the intro: "Track water too?" — a goal in one tap, reminders optional */
export function WaterIntro({ onDone }: { onDone: () => void }) {
  const [weight, setWeight] = useState('')
  const [remind, setRemind] = useState(true)
  const goal = suggestGoal(Number(weight) || undefined, 'normal', false)
  const finish = async (yes: boolean) => {
    if (yes) {
      if (remind) await askNotifications().catch(() => 'denied')
      await saveWater({ show: true, goal, weight: Number(weight) || undefined, reminders: { ...waterSettings({}).reminders, on: remind } })
      await scheduleWaterReminders(waterSettings({ water: { show: true, goal, reminders: { ...waterSettings({}).reminders, on: remind } } }))
    } else await saveWater({ show: false })
    onDone()
  }
  return (
    <motion.div className="wintro" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.35 }}>
      <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.1, type: 'spring', stiffness: 160, damping: 18 }} className="wintro-glass">
        <Glass pct={0.62} size={110} />
        {[0, 1, 2].map((i) => (
          <motion.span key={i} className="wdrop" style={{ left: `${30 + i * 20}%` }} animate={{ y: [-50, 30], opacity: [0, 1, 0] }} transition={{ duration: 1.6, repeat: Infinity, delay: i * 0.5, ease: 'easeIn' }}>
            💧
          </motion.span>
        ))}
      </motion.div>
      <motion.h1 initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.2 }}>
        Track water too?
      </motion.h1>
      <motion.p initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.3 }} className="muted">
        A 💧 button next to 👁 and a small bar on Tracking. Log a glass in one tap, with gentle reminders.
      </motion.p>
      <motion.div className="wintro-card" initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.4 }}>
        <div className="field" style={{ marginBottom: 10 }}>
          <label>Your weight (optional) — for a personal goal</label>
          <input className="input num" inputMode="decimal" placeholder="kg, e.g. 70" value={weight} onChange={(e) => setWeight(e.target.value.replace(/[^0-9.]/g, ''))} />
        </div>
        <div className="wintro-goal">
          Daily goal <b>{fmtWater(goal, 'ml')}</b>
        </div>
        <div className="row" style={{ padding: '6px 0 0' }}>
          <div className="main">
            <div className="title">Remind me to drink</div>
            <div className="sub">Every 2 h, 8 am – 10 pm (change any time)</div>
          </div>
          <Toggle on={remind} onChange={setRemind} />
        </div>
      </motion.div>
      <motion.button whileTap={{ scale: 0.97 }} className="btn primary block" style={{ height: 56 }} onClick={() => finish(true)} initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.5 }}>
        💧 Yes, track water
      </motion.button>
      <button className="btn block mt" onClick={() => finish(false)}>
        No thanks
      </button>
      <p className="note center">You can turn it on later in More → Water tracker.</p>
    </motion.div>
  )
}

/** Full water tracker: progress, quick add, tips, today's log, week, streak, goal + reminders */
export function WaterSheet({ d, open, onClose }: { d: AppData; open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Water" full>
      {open && <WaterBody d={d} />}
    </Sheet>
  )
}

function WaterBody({ d }: { d: AppData }) {
  const { toast } = useUI()
  const logs = useWater()
  const w = waterSettings(d.settings)
  const today = todayLogs(logs)
  const drunk = total(today)
  const pct = drunk / w.goal
  const p = pace(w, drunk)
  const tip = waterTip(w, logs)
  const days = useMemo(() => week(logs), [logs])
  const fire = streak(logs, w.goal)
  const best = Math.max(w.goal, ...days.map((x) => x.ml))
  const [custom, setCustom] = useState('')
  const [drops, setDrops] = useState(0)
  const settingsRef = useRef<HTMLDivElement>(null)
  const suggested = suggestGoal(w.weight, w.activity, w.hot)

  const add = async (ml: number) => {
    await drink(ml)
    setDrops((x) => x + 1)
    if ('vibrate' in navigator) navigator.vibrate?.(12)
    if (drunk < w.goal && drunk + ml >= w.goal) toast('Daily water goal reached! 🎉', '💧')
  }
  const set = async (patch: Partial<WaterSettings>) => {
    await saveWater(patch)
    if (patch.reminders || patch.sizes || patch.unit) await scheduleWaterReminders(waterSettings({ water: { ...w, ...patch, reminders: { ...w.reminders, ...(patch.reminders ?? {}) } } }))
  }
  const statusText = { done: 'Goal reached 🎉', ahead: 'Ahead of pace 🚀', on: 'On track 👍', behind: 'A little behind ⏰' }[p.status]

  return (
    <div className="wsheet">
      {/* skipped at the start? switch it on right here */}
      <AnimatePresence initial={false}>
        {!w.show && (
          <motion.div className="card w-enable" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0, marginBottom: 0, padding: 0 }}>
            <span style={{ fontSize: 30 }}>💧</span>
            <div className="grow">
              <b>Water tracking is off</b>
              <div className="muted" style={{ fontSize: 13 }}>
                Turn it on to get the 💧 button and water bar on Tracking{w.reminders.on ? '' : ', plus gentle reminders'}.
              </div>
            </div>
            <button
              className="btn primary sm"
              onClick={async () => {
                await set({ show: true, reminders: { ...w.reminders, on: true } })
                toast('Water tracking is on', '💧')
              }}
            >
              Turn on
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      {/* big progress */}
      <div className="whero">
        <div className="whero-glass">
          <Glass pct={pct} size={120} />
          <AnimatePresence>
            {drops > 0 &&
              [0, 1, 2].map((i) => (
                <motion.span
                  key={`${drops}-${i}`}
                  className="wdrop"
                  initial={{ opacity: 1, y: -60, x: (i - 1) * 22 }}
                  animate={{ opacity: 0, y: 40 }}
                  transition={{ duration: 0.7, delay: i * 0.08, ease: 'easeIn' }}
                >
                  💧
                </motion.span>
              ))}
          </AnimatePresence>
        </div>
        <div>
          <div className="whero-big">{fmtWater(drunk, w.unit)}</div>
          <div className="muted">of {fmtWater(w.goal, w.unit)} today · {Math.round(pct * 100)}%</div>
          <div className={`wstatus ${p.status}`}>{statusText}</div>
          {p.status !== 'done' && (
            <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>
              By now: {fmtWater(p.expected, w.unit)}
            </div>
          )}
        </div>
      </div>

      {/* quick add */}
      <div className="wquick">
        {w.sizes.map((ml) => (
          <motion.button key={ml} whileTap={{ scale: 0.9 }} className="wq" onClick={() => add(ml)}>
            <span>{sizeIcon(ml)}</span>+{fmtWater(ml, w.unit)}
          </motion.button>
        ))}
      </div>
      <div className="wcustom">
        <input className="input num" inputMode="decimal" placeholder={`Other amount (${w.unit})`} value={custom} onChange={(e) => setCustom(e.target.value.replace(/[^0-9.]/g, ''))} />
        <button
          className="btn primary"
          disabled={!Number(custom)}
          onClick={() => {
            add(toMl(Number(custom), w.unit))
            setCustom('')
          }}
        >
          Add
        </button>
        <button
          className="btn"
          disabled={!today.length}
          onClick={async () => {
            const l = await undoLast()
            if (l) toast(`Removed ${fmtWater(l.ml, w.unit)}`, '↩️')
          }}
          aria-label="Undo last"
        >
          <Icon name="back" size={18} />
        </button>
      </div>

      <motion.div key={tip.text} className="wtip" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
        <span>{tip.icon}</span>
        {tip.text}
      </motion.div>

      {/* week + streak */}
      <div className="section-title sm">This week {fire > 0 && <span className="wfire">🔥 {fire} day{fire === 1 ? '' : 's'} in a row</span>}</div>
      <div className="card wweek">
        {days.map((x, i) => (
          <div key={i} className="wday">
            <div className="wday-bar">
              <motion.i
                initial={{ height: 0 }}
                animate={{ height: `${(x.ml / best) * 100}%` }}
                transition={{ delay: i * 0.05, type: 'spring', stiffness: 120, damping: 18 }}
                className={x.ml >= w.goal ? 'met' : ''}
              />
              <span className="wday-goal" style={{ bottom: `${(w.goal / best) * 100}%` }} />
            </div>
            <small>{i === 6 ? 'Today' : x.day.toLocaleDateString(undefined, { weekday: 'short' })}</small>
          </div>
        ))}
      </div>

      {/* today's log */}
      {today.length > 0 && (
        <>
          <div className="section-title sm">Today</div>
          <div className="list">
            <AnimatePresence initial={false}>
              {today.map((l) => (
                <motion.div key={l.id} className="row" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
                  <span className="ico">{sizeIcon(l.ml)}</span>
                  <div className="main">
                    <div className="title">{fmtWater(l.ml, w.unit)}</div>
                    <div className="sub">{new Date(l.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</div>
                  </div>
                  <button className="muted" aria-label="Delete" onClick={() => db.water.delete(l.id!)}>
                    <Icon name="close" size={16} />
                  </button>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </>
      )}

      {/* goal */}
      <div className="section-title sm" ref={settingsRef}>
        Daily goal
      </div>
      <div className="card">
        <div className="wgoal">
          <button className="btn sm" onClick={() => set({ goal: Math.max(500, w.goal - 250) })} aria-label="Less">
            −
          </button>
          <b>{fmtWater(w.goal, w.unit)}</b>
          <button className="btn sm" onClick={() => set({ goal: Math.min(6000, w.goal + 250) })} aria-label="More">
            +
          </button>
        </div>
        {suggested !== w.goal && (
          <motion.button initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="sugg-chip on" style={{ margin: '10px auto 0', display: 'flex' }} onClick={() => set({ goal: suggested })}>
            ✨ Suggested for you: {fmtWater(suggested, w.unit)} · Use it
          </motion.button>
        )}
        <div className="grid-2 mt">
          <div className="field">
            <label>Your weight (kg)</label>
            <input
              className="input num"
              inputMode="decimal"
              placeholder="e.g. 70"
              defaultValue={w.weight ?? ''}
              onBlur={(e) => set({ weight: Number(e.target.value) || undefined })}
            />
          </div>
          <div className="field">
            <label>Unit</label>
            <Segmented
              value={w.unit}
              onChange={(unit) => set({ unit })}
              options={[
                { value: 'ml', label: 'ml' },
                { value: 'oz', label: 'oz' },
              ]}
            />
          </div>
        </div>
        <div className="field">
          <label>How active are you?</label>
          <Segmented
            value={w.activity ?? 'normal'}
            onChange={(activity) => set({ activity })}
            options={[
              { value: 'low', label: 'Light' },
              { value: 'normal', label: 'Normal' },
              { value: 'high', label: 'Very active' },
            ]}
          />
        </div>
        <div className="row" style={{ padding: '6px 0' }}>
          <div className="main">
            <div className="title">Hot weather</div>
            <div className="sub">Adds about half a litre</div>
          </div>
          <Toggle on={!!w.hot} onChange={(hot) => set({ hot })} />
        </div>
        <div className="field" style={{ marginBottom: 0 }}>
          <label>Quick buttons</label>
          <div className="chips">
            {[150, 200, 250, 300, 330, 350, 400, 500, 750, 1000].map((ml) => {
              const on = w.sizes.includes(ml)
              return (
                <button
                  key={ml}
                  className={`chip${on ? ' on' : ''}`}
                  onClick={() => {
                    const next = on ? w.sizes.filter((x) => x !== ml) : [...w.sizes, ml].slice(-4)
                    if (next.length) set({ sizes: next.sort((a, b) => a - b) })
                  }}
                >
                  {sizeIcon(ml)} {fmtWater(ml, w.unit)}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* reminders */}
      <div className="section-title sm">Reminders</div>
      <div className="card">
        <div className="row" style={{ padding: '4px 0' }}>
          <div className="main">
            <div className="title">Remind me to drink</div>
            <div className="sub">{w.reminders.on ? `Every ${w.reminders.every >= 60 ? `${w.reminders.every / 60} h` : `${w.reminders.every} min`}, ${w.reminders.start}–${w.reminders.end}` : 'Off'}</div>
          </div>
          <Toggle
            on={w.reminders.on}
            onChange={async (on) => {
              if (on) {
                const st = await askNotifications()
                if (st === 'denied') toast('Allow notifications for Mony Note to get reminders', '🔔')
              }
              await set({ reminders: { ...w.reminders, on } })
              if (on) toast('Water reminders on', '💧')
            }}
          />
        </div>
        <AnimatePresence initial={false}>
          {w.reminders.on && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} style={{ overflow: 'hidden' }}>
              <div className="grid-2 mt">
                <div className="field">
                  <label>From</label>
                  <input className="input" type="time" value={w.reminders.start} onChange={(e) => set({ reminders: { ...w.reminders, start: e.target.value || '08:00' } })} />
                </div>
                <div className="field">
                  <label>Until</label>
                  <input className="input" type="time" value={w.reminders.end} onChange={(e) => set({ reminders: { ...w.reminders, end: e.target.value || '22:00' } })} />
                </div>
              </div>
              <div className="field">
                <label>How often</label>
                <Segmented
                  value={String(w.reminders.every)}
                  onChange={(v) => set({ reminders: { ...w.reminders, every: Number(v) } })}
                  options={[
                    { value: '60', label: '1 h' },
                    { value: '90', label: '1.5 h' },
                    { value: '120', label: '2 h' },
                    { value: '180', label: '3 h' },
                  ]}
                />
              </div>
              <div className="row" style={{ padding: '4px 0' }}>
                <div className="main">
                  <div className="title">Smart reminders</div>
                  <div className="sub">Skip when you drank recently or reached your goal (website & computer). Phones show + buttons right in the notification.</div>
                </div>
                <Toggle on={w.reminders.smart} onChange={(smart) => set({ reminders: { ...w.reminders, smart } })} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="row card" style={{ marginTop: 14 }}>
        <div className="main">
          <div className="title">Show on Tracking</div>
          <div className="sub">The water card under your money cards</div>
        </div>
        <Toggle on={w.show} onChange={(show) => set({ show })} />
      </div>
      <p className="note">Suggestions are general guidance, not medical advice. Needs differ with health, pregnancy and climate.</p>
    </div>
  )
}
