import { siteUrl } from '../lib/ledger'
import { openWater } from '../components/Water'
import { motion } from 'framer-motion'
import { Reveal, Row, Screen, Toggle } from '../components/ui'
import { setSetting } from '../db'
import { useUI, type AppData } from '../store'
import { saveWater, waterSettings } from '../lib/water'
import { upcoming as upcomingBills } from '../lib/bills'
import { planConfig, planFromData } from '../lib/plan'
import { planLine } from './Pro'
import { hidePaidOnThisDevice } from '../lib/iap'
import { Capacitor } from '@capacitor/core'
const hidePaid = hidePaidOnThisDevice()
const isIos = Capacitor.getPlatform() === 'ios'
import { Avatar, type Profile, type Session } from './Profile'

export function More({ d }: { d: AppData }) {
  const { push, toast } = useUI()
  const profile = (d.settings.profile as Profile) ?? {}
  const session = d.settings.session as Session | undefined
  const water = waterSettings(d.settings)
  const planCfg = planConfig()
  const plan = planFromData(d.settings, d.txs, planCfg)
  const share = async () => {
    const data = { title: 'Money Note', text: 'Track every coin — Money Note', url: siteUrl() }
    if (navigator.share) await navigator.share(data).catch(() => {})
    else {
      await navigator.clipboard.writeText(data.url)
      toast('Link copied', '🔗')
    }
  }
  return (
    <Screen title="More">
      <Reveal>
        <motion.button whileTap={{ scale: 0.98 }} className="card hstack" onClick={() => push('profile')} style={{ width: '100%', textAlign: 'left', gap: 14, marginBottom: 14 }}>
          <Avatar profile={profile} size={58} />
          <div className="grow" style={{ minWidth: 0 }}>
            <div style={{ fontSize: 19, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{profile.name || 'Set up your profile'}</span>
              {plan.status === 'pro' && <span className="pro-badge">👑 PRO</span>}
            </div>
            <div className="muted" style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {session?.mode === 'account' ? (profile.email ?? 'Signed in') : 'Guest · tap to sign in or edit'}
            </div>
          </div>
          <span style={{ color: 'var(--text-3)' }}>›</span>
        </motion.button>
      </Reveal>
      <Reveal>
        <motion.button
          whileTap={{ scale: 0.98 }}
          onClick={() => push(d.inbox.length ? 'inbox' : 'capture-setup')}
          className="card"
          style={{
            width: '100%',
            textAlign: 'left',
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            padding: 22,
            background: 'linear-gradient(135deg, color-mix(in srgb, var(--blue) 32%, var(--card)), color-mix(in srgb, var(--green) 22%, var(--card)))',
          }}
        >
          <div className="grow">
            <div style={{ fontSize: 22, fontWeight: 750, color: 'var(--text)' }}>⚡ Smart Capture</div>
            <div className="muted" style={{ fontSize: 14.5, marginTop: 6, lineHeight: 1.4 }}>
              {d.inbox.length
                ? `${d.inbox.length} bank message${d.inbox.length > 1 ? 's' : ''} waiting for a category.`
                : 'Record bank SMS, notifications & emails automatically. Set it up in 1 minute.'}
            </div>
          </div>
          <motion.div animate={{ y: [0, -5, 0] }} transition={{ duration: 2.4, repeat: Infinity }} style={{ fontSize: 50 }}>
            📲
          </motion.div>
        </motion.button>
      </Reveal>

      {!hidePaid && (
        <Reveal>
          <motion.button
            whileTap={{ scale: 0.98 }}
            onClick={() => push('pro')}
            className="card hstack mt"
            style={{
              width: '100%',
              textAlign: 'left',
              gap: 14,
              background: 'linear-gradient(135deg, color-mix(in srgb, #ffd60a 24%, var(--card)), color-mix(in srgb, var(--brand-2) 22%, var(--card)))',
            }}
          >
            <motion.span animate={{ rotate: [0, -8, 8, 0] }} transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }} style={{ fontSize: 34 }}>
              👑
            </motion.span>
            <div className="grow">
              <div style={{ fontSize: 19, fontWeight: 750 }}>{plan.status === 'pro' ? 'You are Pro' : 'Money Note Pro · monthly or yearly'}</div>
              <div className="muted" style={{ fontSize: 14 }}>
                {planLine(plan, planCfg)}
              </div>
            </div>
            <span style={{ color: 'var(--text-3)' }}>›</span>
          </motion.button>
        </Reveal>
      )}
      {/* savings goals: their own place */}
      <Reveal>
        <motion.button whileTap={{ scale: 0.98 }} onClick={() => push('goals')} className="card hstack mt goals-card">
          <span style={{ fontSize: 34 }}>🎯</span>
          <div className="grow">
            <div style={{ fontSize: 19, fontWeight: 750 }}>Savings goals</div>
            <div className="muted" style={{ fontSize: 14 }}>
              {d.goals.filter((g) => !g.done).length
                ? `${d.goals.filter((g) => !g.done).length} active · set a target, save towards it, see progress`
                : 'Set a target (phone, trip, emergency fund) and save towards it'}
            </div>
          </div>
          <span style={{ color: 'var(--text-3)' }}>›</span>
        </motion.button>
      </Reveal>

      {/* coming soon: a fitness & gym tracker from the makers of Money Note (not in the App Store build: no placeholders) */}
      {!isIos && (
        <Reveal>
          <div className="soon-card">
            <motion.span className="soon-e" animate={{ rotate: [0, -12, 12, -6, 0] }} transition={{ duration: 1.6, repeat: Infinity, repeatDelay: 2.4 }}>
              🏋️
            </motion.span>
            <div className="grow">
              <div className="soon-t">
                FitNote <span className="soon-tag">COMING SOON</span>
              </div>
              <div className="soon-s">Our gym & fitness tracker: workouts, sets & reps, steps, weight and progress — same simple design as Money Note, on phone and computer.</div>
            </div>
            <button
              className={`btn sm ${d.settings.fitWaitlist ? '' : 'primary'}`}
              onClick={async () => {
                const on = !d.settings.fitWaitlist
                await setSetting('fitWaitlist', on)
                toast(on ? "You're on the list — we'll tell you when FitNote is ready" : 'Removed from the list', on ? '🏋️' : '👋')
              }}
            >
              {d.settings.fitWaitlist ? '✓ On the list' : 'Notify me'}
            </button>
          </div>
        </Reveal>
      )}

      <div className="section-title sm">Tools</div>
      <div className="list">
        <Row
          emoji="🧾"
          color="#FF375F"
          title={
            <>
              Bills & subscriptions <span className="new-tag">NEW</span>
            </>
          }
          sub={(() => {
            const soon = upcomingBills(d.planned, 7).length
            return d.planned.length ? `${d.planned.filter((p) => p.active).length} tracked${soon ? ` · ${soon} due this week` : ''}` : 'Subscriptions, rent, card due dates — get reminded'
          })()}
          end={upcomingBills(d.planned, 2).length ? <span className="badge">{upcomingBills(d.planned, 2).length}</span> : undefined}
          chevron
          onClick={() => push('bills')}
        />
        <Row
          icon="trend"
          color="#30D158"
          title={
            <>
              Investments <span className="new-tag">NEW</span>
            </>
          }
          sub="Stocks, gold, funds, deposits & ideas"
          chevron
          onClick={() => push('investments')}
        />
        <Row
          emoji="⚡"
          color="#FF9F0A"
          title={
            <>
              Quick add shortcuts <span className="new-tag">NEW</span>
            </>
          }
          sub="Back Tap, Siri, widget, Quick Settings tile…"
          chevron
          onClick={() => push('quickadd')}
        />
        {/* water: tap the text to open the tracker, the switch turns the whole tracker on / off */}
        <div className="row">
          <span className="ico">💧</span>
          <button className="main" style={{ textAlign: 'left' }} onClick={openWater}>
            <div className="title">
              Water tracker <span className="new-tag">NEW</span>
            </div>
            <div className="sub">{water.show ? 'Daily goal, reminders & streak' : 'Off'}</div>
          </button>
          <div className="end">
            <Toggle
              label="Water tracker"
              on={water.show}
              onChange={async (show) => {
                await saveWater(
                  show
                    ? { show, reminders: { ...water.reminders, on: water.remindersWere ?? water.reminders.on }, remindersWere: undefined }
                    : { show, reminders: { ...water.reminders, on: false }, remindersWere: water.reminders.on },
                )
                toast(show ? 'Water tracker is on' : 'Water tracker is off', '💧')
              }}
            />
          </div>
        </div>
        <Row
          icon="bell"
          color="#FF9F0A"
          title={
            <>
              Notifications <span className="new-tag">NEW</span>
            </>
          }
          sub="Your alerts · ⚙️ Time Sensitive, quiet hours"
          chevron
          onClick={() => push('alerts')}
        />
        <Row
          icon="budgets"
          color="#FF2D55"
          title="Widgets"
          sub={d.widgets.length ? `${d.widgets.length} widgets · create & customize` : 'Create & customize home widgets'}
          chevron
          onClick={() => push('widgets')}
        />
        <Row icon="bank" color="#5E5CE6" title="Accounts" sub={`${d.accounts.filter((a) => !a.archived).length} wallets, banks & savings`} chevron onClick={() => push('accounts')} />
        <Row icon="tag" color="#FF375F" title="Categories" chevron onClick={() => push('categories')} />
        <Row icon="flag" color="#30B0C7" title="Saving Goals" chevron onClick={() => push('goals')} />
        <Row icon="inbox" color="#0A84FF" title="Capture Inbox" end={d.inbox.length ? <span className="badge">{d.inbox.length}</span> : undefined} chevron onClick={() => push('inbox')} />
        <Row icon="receipt" color="#30D158" title="Attached Photos" chevron onClick={() => push('photos')} />
      </div>

      <div className="section-title sm">Settings</div>
      <div className="list">
        <Row icon="sparkle" color="#FF2D55" title="Appearance" sub="Light/dark, color theme, style, icons" chevron onClick={() => push('settings')} />
        <Row icon="gear" color="#8E8E93" title="General" sub="Currency, week start, capture mode" chevron onClick={() => push('settings')} />
        <Row icon="bell" color="#FFCC00" title="Notifications" chevron onClick={() => push('notifications')} />
        <Row icon="database" color="#8E8E93" title="Data" sub="Backup, restore, reset" chevron onClick={() => push('data')} />
        <Row icon="shield" color="#FF9500" title="Privacy" sub="Blur amounts, app lock" chevron onClick={() => push('privacy')} />
        <Row icon="file" color="#32ADE6" title="Import & Export" sub="CSV, Excel, bank statements" chevron onClick={() => push('importexport')} />
      </div>

      <div className="section-title sm">Misc.</div>
      <div className="list">
        {!hidePaid && <Row emoji="❤️" title="Donate" sub="Help keep Money Note free" chevron onClick={() => push('donate')} />}
        <Row icon="message" color="#30D158" title="Support & Feedback" chevron onClick={() => push('support')} />
        <Row icon="info" color="#0A84FF" title="About" chevron onClick={() => push('about')} />
        <Row icon="shield" color="#8E8E93" title="Privacy Policy" chevron onClick={() => push('legal', { doc: 'privacy' })} />
        <Row icon="file" color="#8E8E93" title="Terms of Use" chevron onClick={() => push('legal', { doc: 'terms' })} />
        <Row icon="share" color="#0A84FF" title="Share App" onClick={share} />
      </div>
      <div className="list mt">
        <Row title="Version" end="1.0.0" />
      </div>
    </Screen>
  )
}
