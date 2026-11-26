import { Capacitor } from '@capacitor/core'
import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { Icon } from '../components/Icon'
import { Screen, Toggle } from '../components/ui'
import { setSetting } from '../db'
import { kindPref, NOTIF_KINDS, notifPrefs, testNotify, type NotifKind, type NotifPrefs } from '../lib/notify'
import { askNotifications, notificationState, type NotifState } from '../lib/permissions'
import { disablePush, enablePush, pushAvailable } from '../lib/push'
import { saveWater, waterSettings } from '../lib/water'
import { useUI, type AppData } from '../store'

/** More → Notifications & alerts: every alert, on/off, Time Sensitive (iPhone) / Priority (Android), quiet hours */
export function NotifySettings({ d }: { d: AppData }) {
  const { toast, push } = useUI()
  const p = notifPrefs(d.settings)
  const plat = Capacitor.getPlatform()
  const tsName = plat === 'android' ? 'Priority' : 'Time Sensitive'
  const [perm, setPerm] = useState<NotifState>('default')
  const [pushOn, setPushOn] = useState(() => !!localStorage.getItem('push-token'))
  useEffect(() => {
    notificationState().then(setPerm)
    const v = () => document.visibilityState === 'visible' && notificationState().then(setPerm)
    document.addEventListener('visibilitychange', v)
    return () => document.removeEventListener('visibilitychange', v)
  }, [])

  const save = (patch: Partial<NotifPrefs>) => setSetting('notifPrefs', { ...p, ...patch })
  const setKind = async (k: NotifKind, v: Partial<{ on: boolean; ts: boolean }>) => {
    const cur = kindPref(p, k)
    await save({ kinds: { ...p.kinds, [k]: { ...cur, ...v } } })
    // the water switch is the same as the water tracker's reminders
    if (k === 'water' && v.on != null) {
      const w = waterSettings(d.settings)
      await saveWater({ reminders: { ...w.reminders, on: v.on } })
    }
  }
  const allOn = NOTIF_KINDS.every((x) => kindPref(p, x.kind).on)

  return (
    <Screen title="Notifications" back pushed>
      {perm !== 'granted' && (
        <motion.div className="card glassy mb hstack" style={{ gap: 14 }} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <span style={{ fontSize: 34 }}>🔔</span>
          <div className="grow">
            <div style={{ fontWeight: 650 }}>Allow notifications</div>
            <div className="muted" style={{ fontSize: 14 }}>
              {perm === 'denied' ? 'Turned off for Mony Note — switch them on in your phone or browser settings.' : 'So reminders can reach you, even when the app is closed.'}
            </div>
          </div>
          {perm !== 'denied' && perm !== 'unsupported' && (
            <button className="btn primary sm" onClick={async () => setPerm(await askNotifications())}>
              Allow
            </button>
          )}
        </motion.div>
      )}

      <div className="ns-explain">
        <span className="ns-badge">⏰ {tsName}</span>
        {plat === 'android'
          ? 'Priority alerts pop up on the screen and make a sound. Others arrive quietly.'
          : 'Time Sensitive alerts stay on the Lock Screen and come through Focus and quiet hours. Others arrive normally.'}
      </div>

      <div className="section-title sm">
        What to notify{' '}
        <button className="link" onClick={() => save({ kinds: Object.fromEntries(NOTIF_KINDS.map((x) => [x.kind, { ...kindPref(p, x.kind), on: !allOn }])) })}>
          {allOn ? 'Turn all off' : 'Turn all on'}
        </button>
      </div>
      <div className="list">
        {NOTIF_KINDS.map((x) => {
          const k = kindPref(p, x.kind)
          return (
            <div key={x.kind} className={`ns-row${k.on ? '' : ' off'}`}>
              <span className="ns-e">{x.emoji}</span>
              <div className="ns-main">
                <div className="ns-t">{x.title}</div>
                <div className="ns-s">{x.sub}</div>
                <AnimatePresence initial={false}>
                  {k.on && (
                    <motion.button
                      type="button"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className={`ns-ts${k.ts ? ' on' : ''}`}
                      onClick={() => setKind(x.kind, { ts: !k.ts })}
                    >
                      {k.ts ? '⏰' : '🔕'} {k.ts ? tsName : `Normal · tap for ${tsName}`}
                    </motion.button>
                  )}
                </AnimatePresence>
              </div>
              <Toggle on={k.on} onChange={(on) => setKind(x.kind, { on })} />
            </div>
          )
        })}
      </div>

      <div className="section-title sm">Timing</div>
      <div className="card">
        <div className="grid-2">
          <div className="field">
            <label>Daily log reminder at</label>
            <input className="input" type="time" value={p.dailyAt} onChange={(e) => save({ dailyAt: e.target.value || '21:00' })} />
          </div>
          <div className="field">
            <label>Weekly summary on</label>
            <select className="input" value={p.summaryDay} onChange={(e) => save({ summaryDay: Number(e.target.value) })}>
              {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((n, i) => (
                <option key={n} value={i}>
                  {n}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="row" style={{ padding: '4px 0' }}>
          <div className="main">
            <div className="title">🌙 Quiet hours</div>
            <div className="sub">Normal reminders wait until morning. {tsName} ones still come through.</div>
          </div>
          <Toggle on={p.quiet.on} onChange={(on) => save({ quiet: { ...p.quiet, on } })} />
        </div>
        <AnimatePresence initial={false}>
          {p.quiet.on && (
            <motion.div className="grid-2 mt" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} style={{ overflow: 'hidden' }}>
              <div className="field">
                <label>From</label>
                <input className="input" type="time" value={p.quiet.start} onChange={(e) => save({ quiet: { ...p.quiet, start: e.target.value || '22:00' } })} />
              </div>
              <div className="field">
                <label>Until</label>
                <input className="input" type="time" value={p.quiet.end} onChange={(e) => save({ quiet: { ...p.quiet, end: e.target.value || '07:00' } })} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="section-title sm">Try it</div>
      <div className="grid-2">
        <button className="btn" onClick={async () => toast((await testNotify(false)) ? 'Sent — check your notifications' : 'Allow notifications first', '🔔')}>
          🔔 Normal
        </button>
        <button className="btn primary" onClick={async () => toast((await testNotify(true)) ? 'Sent — check your Lock Screen' : 'Allow notifications first', '⏰')}>
          ⏰ {tsName}
        </button>
      </div>

      <div className="section-title sm">More</div>
      <div className="list">
        <div className="row">
          <span className="ico-box" style={{ background: '#FF453A' }}>
            <Icon name="bell" />
          </span>
          <div className="main">
            <div className="title">Push from Mony Note</div>
            <div className="sub">{pushAvailable ? 'News & tips, even when the app is closed' : 'Available once online accounts are connected'}</div>
          </div>
          <Toggle
            on={pushOn}
            onChange={async (v) => {
              try {
                if (v) {
                  if (await enablePush((t, b) => toast(`${t}: ${b}`, '🔔'))) setPushOn(true)
                } else {
                  await disablePush()
                  setPushOn(false)
                }
              } catch (e) {
                toast((e as Error).message, '⚠️')
              }
            }}
          />
        </div>
        <div className="row" onClick={() => push('alerts')} role="button">
          <span className="ico-box" style={{ background: '#0A84FF' }}>
            <Icon name="inbox" />
          </span>
          <div className="main">
            <div className="title">Notification center</div>
            <div className="sub">Everything Mony Note told you, in one list</div>
          </div>
          <Icon name="chev" size={18} />
        </div>
      </div>
      {plat === 'ios' && (
        <p className="note">
          If Time Sensitive doesn't show: iPhone Settings → Notifications → Mony Note → turn on <b>Time Sensitive Notifications</b>. In Focus settings you can also allow them.
        </p>
      )}
    </Screen>
  )
}
