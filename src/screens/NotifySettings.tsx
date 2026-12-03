import { Capacitor } from '@capacitor/core'
import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { Icon } from '../components/Icon'
import { Screen, Sheet, Toggle } from '../components/ui'
import { setSetting } from '../db'
import { pickPhoneTone } from '../lib/nativeCapture'
import {
  dailyTimes,
  kindPref,
  NOTIF_KINDS,
  notifPrefs,
  playTone,
  scheduleAll,
  testNotify,
  timeSensitiveWorks,
  toneEmoji,
  toneName,
  TONES,
  upcomingReminders,
  lastScheduleResult,
  type NotifKind,
  type NotifPrefs,
} from '../lib/notify'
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
  const [toneFor, setToneFor] = useState<NotifKind | 'all' | null>(null)
  const [pushOn, setPushOn] = useState(() => !!localStorage.getItem('push-token'))
  // sideloaded iPhone builds can't send Time Sensitive: everything goes out as a normal notification
  const [tsWorks, setTsWorks] = useState(true)
  useEffect(() => {
    timeSensitiveWorks().then(setTsWorks)
  }, [])
  useEffect(() => {
    notificationState().then(setPerm)
    const v = () => document.visibilityState === 'visible' && notificationState().then(setPerm)
    document.addEventListener('visibilitychange', v)
    return () => document.removeEventListener('visibilitychange', v)
  }, [])

  const save = (patch: Partial<NotifPrefs>) => setSetting('notifPrefs', { ...p, ...patch })
  const setKind = async (k: NotifKind, v: Partial<{ on: boolean; ts: boolean; sound: string; soundTitle: string }>) => {
    const cur = kindPref(p, k)
    await save({ kinds: { ...p.kinds, [k]: { ...cur, ...v } } })
    // the water switch is the same as the water tracker's reminders
    if (k === 'water' && v.on != null) {
      const w = waterSettings(d.settings)
      await saveWater({ reminders: { ...w.reminders, on: v.on } })
    }
  }
  const allOn = NOTIF_KINDS.every((x) => kindPref(p, x.kind).on)

  /** sets the sound for one reminder type, or for all of them */
  const chooseTone = async (sound: string, soundTitle?: string) => {
    if (toneFor === 'all') await save({ kinds: Object.fromEntries(NOTIF_KINDS.map((x) => [x.kind, { ...kindPref(p, x.kind), sound, soundTitle }])) })
    else if (toneFor) await setKind(toneFor, { sound, soundTitle })
    playTone(sound)
    toast(`Sound: ${toneName(sound, soundTitle)}`, toneEmoji(sound))
    setToneFor(null)
  }
  const fromPhone = async () => {
    try {
      const cur = toneFor && toneFor !== 'all' ? kindPref(p, toneFor).sound : undefined
      const r = await pickPhoneTone(cur?.startsWith('sys:') ? cur.slice(4) : undefined)
      if (r.cancelled) return
      if (!r.uri) return chooseTone('silent')
      await chooseTone('sys:' + r.uri, r.title)
    } catch (e) {
      toast((e as Error).message, '⚠️')
    }
  }
  const current = toneFor && toneFor !== 'all' ? kindPref(p, toneFor) : undefined

  return (
    <Screen title="Notifications" back pushed>
      {perm !== 'granted' && (
        <motion.div className="card glassy mb hstack" style={{ gap: 14 }} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <span style={{ fontSize: 34 }}>🔔</span>
          <div className="grow">
            <div style={{ fontWeight: 650 }}>Allow notifications</div>
            <div className="muted" style={{ fontSize: 14 }}>
              {perm === 'denied' ? 'Turned off for Money Note — switch them on in your phone or browser settings.' : 'So reminders can reach you, even when the app is closed.'}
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
          : tsWorks
            ? 'Time Sensitive alerts stay on the Lock Screen and come through Focus and quiet hours. Others arrive normally.'
            : "Every alert arrives on the Lock Screen as a normal notification. This copy of Money Note was installed without Apple's Time Sensitive permission (it comes with the App Store version), so alerts can't break through Focus."}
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
                  {k.on && (
                    <motion.button
                      type="button"
                      key="snd"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="ns-ts ns-snd"
                      onClick={() => setToneFor(x.kind)}
                    >
                      {toneEmoji(k.sound)} {toneName(k.sound, k.soundTitle)} ›
                    </motion.button>
                  )}
                </AnimatePresence>
              </div>
              <Toggle on={k.on} onChange={(on) => setKind(x.kind, { on })} />
            </div>
          )
        })}
      </div>

      <button className="btn block mt" onClick={() => setToneFor('all')}>
        🎵 Same sound for everything
      </button>

      <div className="list mt">
        <div className="row">
          <span className="tone-e">📳</span>
          <div className="main">
            <div className="title">Vibrate with notifications</div>
            <div className="sub">{plat === 'ios' ? 'iPhone vibrates by its own setting: Settings → Sounds & Haptics' : 'Buzz with every Money Note alert'}</div>
          </div>
          {plat !== 'ios' && <Toggle on={p.vibrate !== false} onChange={(vibrate) => save({ vibrate })} />}
        </div>
      </div>

      <div className="section-title sm">Timing</div>
      <div className="card">
        <DailyTimes p={p} save={save} />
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

      {plat !== 'web' && <Upcoming d={d} />}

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
            <div className="title">Push from Money Note</div>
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
            <div className="sub">Everything Money Note told you, in one list</div>
          </div>
          <Icon name="chev" size={18} />
        </div>
      </div>
      <Sheet open={!!toneFor} onClose={() => setToneFor(null)} title={toneFor === 'all' ? 'Sound for all reminders' : `Sound · ${NOTIF_KINDS.find((x) => x.kind === toneFor)?.title ?? ''}`}>
        <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
          Tap ▶ to listen, tap the name to choose.
        </p>
        <div className="list">
          {plat === 'android' && (
            <div className={`row${current?.sound.startsWith('sys:') ? ' tone-row sel' : ''}`} role="button" onClick={fromPhone}>
              <span className="tone-e">📱</span>
              <div className="main">
                <div className="title">Choose from phone sounds…</div>
                <div className="sub">{current?.sound.startsWith('sys:') ? `Now: ${toneName(current.sound, current.soundTitle)}` : 'Ringtones, notification and alarm sounds'}</div>
              </div>
              <span className="muted">›</span>
            </div>
          )}
          {TONES.map((t) => (
            <div key={t.key} className={`row tone-row${current?.sound === t.key ? ' sel' : ''}`}>
              <span className="tone-e">{t.emoji}</span>
              <div className="main" role="button" onClick={() => chooseTone(t.key)}>
                <div className="title">{t.name}</div>
                {t.key === 'default' && <div className="sub">{plat === 'ios' ? 'The iPhone notification sound' : plat === 'android' ? 'Your phone notification sound' : 'Your device sound'}</div>}
              </div>
              {t.key !== 'silent' && (t.key !== 'default' || plat === 'android') && (
                <button type="button" className="tone-play" aria-label={`Play ${t.name}`} onClick={() => playTone(t.key)}>
                  ▶
                </button>
              )}
              {current?.sound === t.key && <span className="tone-check">✓</span>}
            </div>
          ))}
        </div>
        {plat === 'ios' && <p className="note">iPhone only lets apps use sounds that come inside the app, so phone ringtones can't be picked here.</p>}
      </Sheet>
      {plat === 'ios' && tsWorks && (
        <p className="note">
          If Time Sensitive doesn't show: iPhone Settings → Notifications → Money Note → turn on <b>Time Sensitive Notifications</b>. In Focus settings you can also allow them.
        </p>
      )}
    </Screen>
  )
}

/** what is really waiting on this phone — so you can see your reminders are set */
function Upcoming({ d }: { d: AppData }) {
  const { toast } = useUI()
  const [list, setList] = useState<{ id: number; title: string; when: string }[] | null>(null)
  const [open, setOpen] = useState(false)
  const [, setTick] = useState(0)
  const load = () =>
    upcomingReminders()
      .then(setList)
      .catch(() => setList([]))
      .finally(() => setTick((x) => x + 1))
  useEffect(() => {
    load()
  }, [])
  return (
    <>
      <div className="section-title sm">
        Waiting on this phone{' '}
        <button
          className="link"
          onClick={async () => {
            const r = await scheduleAll(d, true)
            await load()
            if (!r) toast('Reminders set again', '🔔')
            else if (r.skipped) toast(r.skipped, '⚠️')
            else if (r.error) toast(`Problem: ${r.error}`, '⚠️')
            else toast(`${r.planned - r.failed} reminders set on this phone`, '🔔')
          }}
        >
          Set again
        </button>
      </div>
      <div className="list">
        <button className="row" onClick={() => setOpen((o) => !o)}>
          <span className="ico">🗓️</span>
          <div className="main">
            <div className="title">{list ? `${list.length} reminder${list.length === 1 ? '' : 's'} scheduled` : 'Checking…'}</div>
            <div className="sub">{list?.length ? 'Tap to see them' : 'None yet — tap “Set again”, and allow notifications'}</div>
            <LastRun />
          </div>
          <span className="muted">{open ? '−' : '+'}</span>
        </button>
        {open &&
          list?.slice(0, 40).map((x) => (
            <div key={x.id} className="row" style={{ minHeight: 44 }}>
              <div className="main">
                <div className="title" style={{ fontSize: 14.5 }}>
                  {x.title}
                </div>
                <div className="sub">{x.when}</div>
              </div>
            </div>
          ))}
      </div>
    </>
  )
}

/** when the reminders were last set, and what went wrong (if anything) */
/** "Have you entered your spendings?" — every day, at 1 to 4 times the person picks */
function DailyTimes({ p, save }: { p: NotifPrefs; save: (patch: Partial<NotifPrefs>) => void }) {
  const times = dailyTimes(p)
  const set = (list: string[]) => {
    const clean = [...new Set(list.filter(Boolean))].sort().slice(0, 4)
    save({ dailyTimes: clean, dailyAt: clean[0] ?? '20:00' })
  }
  const label = (t: string) => {
    const [h, m] = t.split(':').map(Number)
    return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  }
  return (
    <div className="field" style={{ marginTop: 6 }}>
      <label>“Have you entered your spendings?”: every day at</label>
      <div className="daily-times">
        {times.map((t, i) => (
          <div key={t + i} className="daily-time">
            <input className="input" type="time" value={t} aria-label={`Reminder time ${i + 1}`} onChange={(e) => e.target.value && set(times.map((x, j) => (j === i ? e.target.value : x)))} />
            {times.length > 1 && (
              <button className="icon-btn" onClick={() => set(times.filter((_, j) => j !== i))} aria-label={`Remove ${label(t)}`}>
                <Icon name="close" size={16} />
              </button>
            )}
          </div>
        ))}
        {times.length < 4 && (
          <button className="chip" onClick={() => set([...times, times.includes('13:00') ? '17:00' : '13:00'])}>
            <Icon name="plus" size={16} /> Add a time
          </button>
        )}
      </div>
      <span className="muted" style={{ fontSize: 12.5, margin: '4px 4px 0' }}>
        Every day{times.length > 1 ? `, ${times.length} times` : ''}: {times.map(label).join(' · ')}. Turn it off with “Daily spending check” above.
      </span>
    </div>
  )
}

function LastRun() {
  const r = lastScheduleResult()
  if (!r) return <div className="sub">Not set yet on this phone</div>
  const when = new Date(r.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  return (
    <div className="sub" style={{ color: r.failed || r.skipped ? 'var(--orange)' : undefined }}>
      {r.skipped ? `${when}: ${r.skipped}` : `Last set ${when}: ${r.planned - r.failed} of ${r.planned} ok${r.error ? ' · ' + r.error : ''}`}
    </div>
  )
}
