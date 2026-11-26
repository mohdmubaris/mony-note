import { useLiveQuery } from 'dexie-react-hooks'
import { AnimatePresence, motion } from 'framer-motion'
import { useState } from 'react'
import { Icon } from '../components/Icon'
import { SafeSetupSheet } from '../components/SafeSetup'
import { confirmDialog, Empty, Screen } from '../components/ui'
import { db } from '../db'
import { safeUrl } from '../lib/donate'
import { clearNotices, markAllRead, markRead } from '../lib/notices'
import { useUI, type AppData, type RouteName } from '../store'
import type { Notice } from '../types'

const TINT: Record<Notice['kind'], string> = {
  welcome: 'var(--blue)',
  tip: 'var(--yellow)',
  reminder: 'var(--teal)',
  budget: 'var(--orange)',
  bill: 'var(--purple)',
  friend: 'var(--green)',
  goal: 'var(--pink)',
  summary: 'var(--blue)',
  news: 'var(--accent)',
}

function ago(t: number) {
  const s = (Date.now() - t) / 1000
  if (s < 60) return 'now'
  if (s < 3600) return `${Math.floor(s / 60)}m`
  if (s < 86400) return `${Math.floor(s / 3600)}h`
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/** Bell in the screen headers, with a live unread count */
export function BellButton() {
  const { push } = useUI()
  const unread = useLiveQuery(() => db.notices.where('read').equals(0).count(), []) ?? 0
  return (
    <motion.button whileTap={{ scale: 0.88 }} className="icon-btn bell-btn" onClick={() => push('alerts')} aria-label={unread ? `Notifications, ${unread} new` : 'Notifications'}>
      <motion.span key={unread} style={{ display: 'grid', transformOrigin: '50% 10%' }} animate={unread ? { rotate: [0, -16, 13, -9, 5, 0] } : {}} transition={{ duration: 0.7, ease: 'easeOut' }}>
        <Icon name="bell" />
      </motion.span>
      <AnimatePresence>
        {unread > 0 && (
          <motion.span className="badge bell-badge" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={{ type: 'spring', stiffness: 600, damping: 24 }}>
            {unread > 9 ? '9+' : unread}
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  )
}

export function AlertsScreen({ d }: { d: AppData }) {
  const { setTab, push, pop } = useUI()
  const list = useLiveQuery(() => db.notices.orderBy('at').reverse().toArray(), []) ?? []
  const [setup, setSetup] = useState(false)
  const unread = list.filter((n) => !n.read).length
  const startOfToday = new Date().setHours(0, 0, 0, 0)
  const groups: [string, Notice[]][] = [
    ['Today', list.filter((n) => n.at >= startOfToday)],
    ['Earlier', list.filter((n) => n.at < startOfToday)],
  ]

  const open = (n: Notice) => {
    if (!n.read) markRead(n.id!)
    const a = n.action
    if (!a) return
    if (a.safeSetup) return setSetup(true)
    if (a.url) {
      const u = safeUrl(a.url)
      if (u) window.open(u, '_blank', 'noopener,noreferrer')
      return
    }
    if (a.tab) {
      pop()
      setTimeout(() => setTab(a.tab!), 30)
      return
    }
    if (a.route) push(a.route as RouteName, a.params)
  }

  return (
    <Screen
      title="Notifications"
      back
      pushed
      right={
        <>
          {unread > 0 && (
            <button className="pill-btn" style={{ padding: '0 14px', color: 'var(--accent)' }} onClick={() => markAllRead()}>
              Read all
            </button>
          )}
          {/* alert settings: what to notify, Time Sensitive, quiet hours */}
          <motion.button whileTap={{ scale: 0.88 }} className="icon-btn" onClick={() => push('notifications')} aria-label="Notification settings">
            <Icon name="gear" />
          </motion.button>
        </>
      }
    >
      {list.length === 0 ? (
        <Empty emoji="🔔" title="You're all caught up" text="Reminders about bills, budgets, friends and your weekly summary show up here." />
      ) : (
        <>
          {groups.map(([label, items]) =>
            items.length ? (
              <div key={label}>
                <div className="section-title sm">{label}</div>
                <div className="list">
                  <AnimatePresence initial={false}>
                    {items.map((n, i) => (
                      <motion.button
                        key={n.id}
                        layout="position"
                        className={`row notice${n.read ? '' : ' unread'}`}
                        onClick={() => open(n)}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.25, delay: Math.min(i, 8) * 0.025 }}
                      >
                        <span className="notice-ic" style={{ '--c': TINT[n.kind] } as React.CSSProperties}>
                          {n.icon}
                        </span>
                        <div className="main">
                          <div className="title">{n.title}</div>
                          <div className="notice-body">{n.body}</div>
                        </div>
                        <div className="notice-end">
                          <span>{ago(n.at)}</span>
                          {!n.read && <i className="dot" />}
                        </div>
                      </motion.button>
                    ))}
                  </AnimatePresence>
                </div>
              </div>
            ) : null,
          )}
          <button
            className="btn block mt"
            onClick={async () => {
              if (await confirmDialog({ title: 'Clear all notifications?', ok: 'Clear', danger: true })) clearNotices()
            }}
          >
            <Icon name="trash" size={18} /> Clear all
          </button>
        </>
      )}
      <p className="note">
        Made on your device from your own data. Turn automatic reminders on or off in More → Notifications.
      </p>
      <SafeSetupSheet open={setup} onClose={() => setSetup(false)} plan={d.settings.safePlan as never} />
    </Screen>
  )
}
