import { AnimatePresence, motion, MotionConfig } from 'framer-motion'
import { Activity, useEffect, useRef, useState, type ReactNode, useMemo } from 'react'
import { flushSync } from 'react-dom'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Icon, type IconName } from './components/Icon'
import { Logo } from './components/Logo'
import { Overlays } from './components/Overlays'
import { TxSheet } from './components/TxSheet'
import { ConfirmHost, spring, useIsDesktop } from './components/ui'
import { ensureSeed, setSetting } from './db'
import { authConfigured, watchUser, type AppUser } from './lib/auth'
import { AuthScreen } from './screens/Auth'
import { Onboarding, Permissions, Splash } from './screens/Onboarding'
import { Avatar, ProfileScreen, type Profile, type Session } from './screens/Profile'
import { ingest, ingestFromUrl, ingestWithCategory } from './lib/capture'
import { APP_VERSION, fetchRemoteConfig, heartbeat, reportError, syncParserRules, versionLess, type RemoteConfig } from './lib/cloud'
import { donationAnswer, shouldAskForDonation } from './lib/donate'
import { dueReminders } from './lib/ledger'
import { cleanupDemoSpaces, joinSpace, myDisplayName, publish, subscribeSpace } from './lib/spaces'
import { useLiveQuery } from 'dexie-react-hooks'
import { confirmDialog } from './components/ui'
import { db } from './db'
import { autoBackupTick, watchChanges } from './lib/vault'
import { startSync, syncShowedBar } from './lib/sync'
import { primeRates } from './lib/fx'
import { kindPref, migrateNotifDefaults, notifPrefs, scheduleAll, dailyTimes } from './lib/notify'
import { autoSaveTick } from './lib/icloud'
import { recordQuick } from './lib/nativeCapture'
import { canNativeCapture, captureStatus, drainCaptured, onCaptured, pushCaptureConfig, pushWidgetData, setSecureScreen } from './lib/nativeCapture'
import { CaptureTutorial } from './components/CaptureTutorial'
import { WaterIntro, WaterSheet } from './components/Water'
import { drink, dueWebReminder, fmtWater, listenWaterActions, scheduleWaterReminders, waterSettings } from './lib/water'
import { dayKey, todayISO } from './lib/format'
import { DonatePrompt, DonateScreen } from './screens/Donate'
import { WidgetsScreen } from './screens/Widgets'
import { homeSummary, phoneWidgets, widgetExtras, widgetSnapshot } from './lib/widgets'
import { onIosAction, pushIosQuick, pushIosWidget, takeIosAction, takeIosQuick } from './lib/iosWidget'
import { checkRenewalAlerts, notify, processPlanned } from './lib/data'
import { Budgets } from './screens/Budgets'
import { CaptureSetup, Inbox, MonthBalance, Photos, SafeDetail } from './screens/Capture'
import { AccountDetail, Accounts, Categories, CategoryDetail, Goals } from './screens/Manage'
import { Friends, PersonDetail } from './screens/Friends'
import { LegalScreen } from './screens/Legal'
import { SpaceDetail } from './screens/Spaces'
import { More } from './screens/More'
import { Overview } from './screens/Overview'
import { About, checkPin, DataScreen, General, ImportExport, Privacy, Support, type StoredPin } from './screens/Settings'
import { Tracking } from './screens/Tracking'
import { AlertsScreen } from './screens/Alerts'
import { InvestmentsScreen } from './screens/Investments'
import { StatementView } from './screens/Statement'
import { QuickAddGuide } from './screens/QuickAdd'
import { NotifySettings } from './screens/NotifySettings'
import { Landing } from './screens/Landing'
import { runAutoNotices, syncAdminNotices } from './lib/notices'
import { AppBanner } from './components/AppBanner'
import { UIProvider, useAppearance, useData, useTheme, useUI, type AppData, type Route, type Tab } from './store'
import { useOpenWidgetFromPhone } from './screens/Widgets'
import { BillSheetHost, BillsScreen } from './screens/Bills'
import { upcoming as upcomingBills } from './lib/bills'
const billsSoon = (d: AppData) => upcomingBills(d.planned, 3).length
import { ensureTrialStart, planConfig, planFromData, refreshEntitlement, type PlanState } from './lib/plan'
import { AdBar } from './components/Ads'
import { ProScreen } from './screens/Pro'
import { setHaptics } from './lib/haptics'
import { refreshStoreEntitlement } from './lib/iap'
import type { ThemeMode } from './types'

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'tracking', label: 'Tracking', icon: 'tracking' },
  { id: 'overview', label: 'Overview', icon: 'overview' },
  { id: 'budgets', label: 'Budgets', icon: 'budgets' },
  { id: 'friends', label: 'Friends', icon: 'people' },
  { id: 'more', label: 'More', icon: 'more' },
]

/** the website's home page: first visit on the web (not the phone / Windows apps), or /home */
function wantsLanding() {
  if (location.pathname === '/home') return true
  const w = window as unknown as { Capacitor?: { isNativePlatform?: () => boolean }; electron?: unknown }
  if (w.Capacitor?.isNativePlatform?.() || w.electron) return false
  if (new URLSearchParams(location.search).toString()) return false // capture / join / widget links go straight to the app
  // anyone who already used the app (or chose "use in browser") goes straight in
  return !localStorage.getItem('landing-seen') && !localStorage.getItem('tab') && !localStorage.getItem('look-cache')
}

export default function App() {
  const [landing, setLanding] = useState(wantsLanding)
  // a friend opened a shared money history (mony-note.web.app/#st=…): show just that page
  if (location.hash.startsWith('#st=')) return <StatementView />
  if (landing)
    return (
      <Landing
        onStart={() => {
          localStorage.setItem('landing-seen', '1')
          if (location.pathname === '/home') history.replaceState(null, '', '/')
          document.title = 'Money Note — track every coin'
          setLanding(false)
        }}
      />
    )
  return (
    <UIProvider>
      <Root />
    </UIProvider>
  )
}

function Root() {
  const [ready, setReady] = useState(false)
  const [splashDone, setSplashDone] = useState(false)
  useEffect(() => {
    ensureSeed().then(() => setReady(true))
    const reduce = localStorage.getItem('look-cache')?.includes('"motion":"reduce"')
    const t = setTimeout(() => setSplashDone(true), reduce ? 500 : 1900)
    return () => clearTimeout(t)
  }, [])
  const d = useData()
  useTheme(d?.settings.theme as ThemeMode | undefined)
  const reduceMotion = useAppearance(d?.settings)
  const session = d?.settings.session as Session | null | undefined

  // An account session ends when Firebase says the user is signed out (e.g. "remember me" was off)
  useEffect(() => {
    if (session?.mode !== 'account' || !authConfigured) return
    return watchUser((u) => {
      if (!u) setSetting('session', null)
    })
  }, [session?.mode])

  const onAuthed = async (u: AppUser) => {
    const prev = ((d?.settings.profile as Profile) ?? {}) as Profile
    await setSetting('profile', { ...prev, name: prev.name || u.name || undefined, email: u.email ?? prev.email, avatar: prev.avatar || u.photo || undefined })
    await setSetting('session', { mode: 'account', uid: u.uid, provider: u.provider } satisfies Session)
  }

  // free trial (90 days or 500 entries) → Money Note Pro
  const [planCfg, setPlanCfg] = useState(planConfig)
  useEffect(() => {
    ensureTrialStart().catch(() => {})
    fetchRemoteConfig().catch(() => {})
    const h = () => setPlanCfg(planConfig())
    window.addEventListener('mony-plan', h)
    return () => window.removeEventListener('mony-plan', h)
  }, [])
  // Pro belongs to the account: ask the server when signed in, and again when the app comes back
  const storeUid = session?.mode === 'account' ? (session.uid ?? null) : null
  useEffect(() => {
    refreshStoreEntitlement(storeUid).catch(() => {})
    const v = () => document.visibilityState === 'visible' && refreshStoreEntitlement(storeUid).catch(() => {})
    document.addEventListener('visibilitychange', v)
    return () => document.removeEventListener('visibilitychange', v)
  }, [storeUid])
  useEffect(() => {
    if (session?.mode !== 'account') return
    refreshEntitlement().catch(() => {})
    const v = () => document.visibilityState === 'visible' && refreshEntitlement().catch(() => {})
    document.addEventListener('visibilitychange', v)
    return () => document.removeEventListener('visibilitychange', v)
  }, [session?.mode])
  const plan = useMemo(() => (d ? planFromData(d.settings, d.txs, planCfg) : null), [d, planCfg])

  const phase = !splashDone || !ready || !d ? 'splash' : !d.settings.onboarded ? 'onboard' : !d.settings.permsDone ? 'perms' : !d.settings.waterAsked ? 'water' : !session ? 'auth' : 'app'

  return (
    <MotionConfig reducedMotion={reduceMotion ? 'always' : 'user'}>
      <div className="ambient" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
        <i />
      </div>
      <ErrorBoundary>
        <AnimatePresence mode="wait">
          {phase === 'splash' && <Splash key="splash" />}
          {phase === 'onboard' && <Onboarding key="onboard" onDone={() => setSetting('onboarded', true)} />}
          {phase === 'perms' && d && <Permissions key="perms" currency={(d.settings.currency as string) || 'USD'} hasData={d.txs.length > 0} onDone={() => setSetting('permsDone', true)} />}
          {phase === 'water' && <WaterIntro key="water" onDone={() => setSetting('waterAsked', true)} />}
          {phase === 'auth' && <AuthScreen key="auth" onAuthed={onAuthed} onGuest={() => setSetting('session', { mode: 'guest' } satisfies Session)} />}
          {phase === 'app' && d && (
            <motion.div key="app" style={{ height: '100%' }} initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}>
              <Shell d={d} plan={plan} />
            </motion.div>
          )}
        </AnimatePresence>
      </ErrorBoundary>
      <Overlays />
    </MotionConfig>
  )
}

function Shell({ d, plan }: { d: AppData; plan: PlanState | null }) {
  const ui = useUI()
  const { tab, setTab, stack, openTx, toast, togglePrivacy, privacy } = ui
  const desktop = useIsDesktop()
  useOpenWidgetFromPhone(d)
  const [locked, setLocked] = useState(!!d.settings.pin)
  const [dragging, setDragging] = useState(false)
  const [remote, setRemote] = useState<RemoteConfig | null>(null)
  const [askDonate, setAskDonate] = useState(false)
  // latest values for use inside timers (avoid stale closures)
  const live = useRef({ txOpen: false, locked: false })
  live.current = { txOpen: !!ui.txDraft, locked }

  // once in a while, right after a happy moment (a saved transaction), politely ask for a donation
  const donateTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    if (!ui.burst) return // the burst clearing itself must NOT cancel the pending check
    if (donateTimer.current) clearTimeout(donateTimer.current)
    donateTimer.current = setTimeout(async () => {
      if (live.current.txOpen || live.current.locked) return
      if (await shouldAskForDonation()) {
        await donationAnswer('asked')
        setAskDonate(true)
      }
    }, 1900)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ui.burst?.id])
  useEffect(() => () => void (donateTimer.current && clearTimeout(donateTimer.current)), [])
  const [hiddenAnn, setHiddenAnn] = useState(() => localStorage.getItem('ann-dismissed'))

  // crash reports (throttled)
  useEffect(() => {
    let last = 0
    const send = (msg: string, stack?: string) => {
      if (Date.now() - last < 30000) return
      last = Date.now()
      reportError(msg, stack)
    }
    const onErr = (e: ErrorEvent) => send(e.message, e.error?.stack)
    const onRej = (e: PromiseRejectionEvent) => send(String(e.reason?.message ?? e.reason), e.reason?.stack)
    window.addEventListener('error', onErr)
    window.addEventListener('unhandledrejection', onRej)
    return () => (window.removeEventListener('error', onErr), window.removeEventListener('unhandledrejection', onRej))
  }, [])

  // start-up tasks: deep-link capture, planned items, renewal alerts
  useEffect(() => {
    ingestFromUrl().then((got) => got && toast('Bank message captured', '⚡'))
    const q = new URLSearchParams(location.search)
    const nt = q.get('new')
    if (nt) {
      openTx({ ...(['expense', 'income', 'deposit', 'withdrawal', 'saving', 'transfer'].includes(nt) ? { type: nt as never } : {}), skipPicker: !!q.get('scan') })
      if (q.get('scan')) setTimeout(() => document.querySelector<HTMLInputElement>('input[type=file][accept*="pdf"]')?.click(), 600)
    }
    if (q.get('open') === 'inbox') ui.push('inbox')
    if (q.has('new') || q.has('open')) history.replaceState(null, '', location.pathname)
    processPlanned().then((r) => r.length && toast(`Reminder: ${r[0]}${r.length > 1 ? ` +${r.length - 1}` : ''}`, '🗓️'))
    checkRenewalAlerts()
    // friends ledger: due today / overdue
    const due = dueReminders(d.people, d.debts)
    if (due.length) {
      setTimeout(() => toast(due.length === 1 ? due[0] : `${due[0]} · +${due.length - 1} more`, '⏰'), 1200)
      notify('Friends ledger', due.join('\n'), 'friends')
    }
    if (d.settings.blurOnStart && !privacy) togglePrivacy()
    const beat = () => (d.settings.session as Session | null)?.mode === 'account' && heartbeat((d.settings.profile as Profile) ?? {}, !!d.settings.pro)
    beat()
    fetchRemoteConfig().then(setRemote)
    primeRates((d.settings.currency as string) || 'USD')
    syncParserRules()
    cleanupDemoSpaces()
    watchChanges()
    const id = setInterval(checkRenewalAlerts, 60 * 60 * 1000)
    const hb = setInterval(beat, 3 * 60 * 60 * 1000)
    const ab = setInterval(() => (autoBackupTick(), autoSaveTick()), 15 * 60 * 1000)
    const onHide = () => document.visibilityState === 'hidden' && (autoBackupTick(), autoSaveTick())
    document.addEventListener('visibilitychange', onHide)
    return () => (clearInterval(id), clearInterval(hb), clearInterval(ab), document.removeEventListener('visibilitychange', onHide))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Sync with my other devices (same account): starts by itself, merges both ways, updates live
  const accountUid = (d.settings.session as Session | null)?.mode === 'account' ? ((d.settings.session as Session).uid ?? 'me') : null
  useEffect(() => {
    if (!accountUid) return
    let stop: (() => void) | undefined
    let dead = false
    startSync((n) => n > 0 && !syncShowedBar() && toast('Synced with your other devices', '☁️'))
      .then((s) => (dead ? s() : (stop = s)))
      .catch(() => {})
    return () => {
      dead = true
      stop?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountUid])

  // Android: bank SMS / email / payment-app notifications captured in the background
  const [capTut, setCapTut] = useState(false)
  useEffect(() => {
    if (!canNativeCapture()) return
    let busy = false
    const take = async () => {
      if (busy) return
      busy = true
      try {
        const r = await drainCaptured()
        if (r.action === 'add') openTx()
        if (r.action === 'water') window.dispatchEvent(new Event('mony-water'))
        if (r.action === 'widgets') ui.push('widgets')
        if (r.action === 'bills') ui.push('bills')
        if (r.action === 'scan') {
          openTx({ type: 'expense', skipPicker: true })
          setTimeout(() => document.querySelector<HTMLInputElement>('input[type=file][accept*="pdf"]')?.click(), 600)
        }
        if (r.action?.startsWith('widget:')) window.dispatchEvent(new CustomEvent('mony-open-widget', { detail: Number(r.action.slice(7)) }))
        if (r.water) toast(`+${r.water} ml water from your widget`, '💧')
        if (r.quick) toast(`Added ${r.quick} quick entr${r.quick === 1 ? 'y' : 'ies'}`, '⚡')
        if (r.open) {
          const it = r.open
          openTx({ inboxId: it.id, type: it.parsed.type ?? 'expense', amount: it.parsed.amount, note: it.parsed.merchant, merchant: it.parsed.merchant, date: new Date(it.receivedAt - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16), source: it.source === 'paste' ? 'share' : it.source })
        } else if (r.saved) toast(`Added ${r.saved} payment${r.saved === 1 ? '' : 's'} from your notifications`, '⚡')
        else if (r.waiting) toast(`${r.waiting} new in Capture Inbox — tap to choose what ${r.waiting === 1 ? 'it was' : 'they were'} for`, '📥')
      } catch {
        /* the native part is missing (older app build) */
      } finally {
        busy = false
      }
    }
    take()
    const off = onCaptured(take)
    const vis = () => document.visibilityState === 'visible' && take()
    document.addEventListener('visibilitychange', vis)
    // first time in the Android app: the quick tutorial
    const t = setTimeout(async () => {
      if (d.settings.captureIntro || live.current.txOpen || live.current.locked) return
      if (!(await captureStatus()).listener) setCapTut(true)
    }, 5000)
    const open = () => setCapTut(true)
    window.addEventListener('mony-capture-tutorial', open)
    return () => (off(), document.removeEventListener('visibilitychange', vis), clearTimeout(t), window.removeEventListener('mony-capture-tutorial', open))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // iPhone: entries from Siri / Back Tap / Action Button ("Add expense") + categories for its question
  useEffect(() => {
    const take = async () => {
      const q = await takeIosQuick()
      const n = await recordQuick(q.items)
      if (n) toast(`Added ${n} quick entr${n === 1 ? 'y' : 'ies'}`, '⚡')
      // water glasses logged from the Lock Screen / Control Center
      let ml = 0
      for (const w of q.water) if (w.ml > 0 && w.ml <= 5000) (await drink(w.ml, w.at || Date.now()), (ml += w.ml))
      if (ml) toast(`+${ml} ml water from your widget`, '💧')
      // bank messages from the "Save bank message" Shortcuts action
      let saved = 0
      let waiting = 0
      for (const c of q.captures) {
        if (!c.text) continue
        const s = await ingestWithCategory(c.text, 'sms', c.category)
        if (s === 'saved') saved++
        else if (s === 'inbox') waiting++
      }
      if (saved || waiting) toast(`${saved ? `${saved} payment${saved > 1 ? 's' : ''} saved` : ''}${saved && waiting ? ' · ' : ''}${waiting ? `${waiting} in Capture Inbox` : ''}`, '📩')
    }
    take()
    const vis = () => document.visibilityState === 'visible' && take()
    document.addEventListener('visibilitychange', vis)
    return () => document.removeEventListener('visibilitychange', vis)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    const names = (k: 'expense' | 'income') => d.categories.filter((c) => c.kind === k && !c.archived).sort((a, b) => a.order - b.order).map((c) => c.name)
    const fav = widgetExtras(d).favorites[0]
    const w = waterSettings(d.settings)
    pushIosQuick((d.settings.currency as string) || '', { expense: names('expense'), income: names('income') }, fav ? { id: fav.id, name: fav.name, emoji: fav.emoji } : undefined, w.show ? (w.sizes[0] ?? 250) : undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.categories, d.settings.currency, d.settings.water, d.txs.length])

  // iPhone widget "+" → new transaction
  useEffect(() => {
    const check = () =>
      takeIosAction().then(async (a) => {
        if (a === 'add') openTx()
        else if (a?.startsWith('add?')) {
          // widget: favourite category / quick add → straight to the amount
          const q = new URLSearchParams(a.slice(4))
          const type = q.get('type') === 'income' ? 'income' : 'expense'
          const cat = Number(q.get('cat'))
          const amount = Number(q.get('amount'))
          if (q.get('scan')) {
            // quick action "Scan receipt": open the form and the receipt picker
            openTx({ type, skipPicker: true })
            setTimeout(() => document.querySelector<HTMLInputElement>('input[type=file][accept*="pdf"]')?.click(), 600)
          } else openTx({ type, ...(cat > 0 && d.catMap.has(cat) ? { categoryId: cat } : {}), ...(amount > 0 && amount < 1e9 ? { amount } : {}) })
        }
        else if (a === 'water') window.dispatchEvent(new Event('mony-water'))
        else if (a === 'bills') ui.push('bills')
        else if (a?.startsWith('widget:')) window.dispatchEvent(new CustomEvent('mony-open-widget', { detail: Number(a.slice(7)) }))
        else if (a?.startsWith('water:')) {
          const ml = Number(a.slice(6))
          if (ml > 0 && ml <= 5000) {
            await drink(ml)
            toast(`+${ml} ml water logged`, '💧')
          }
        }
      })
    check()
    const off = onIosAction(check)
    const vis = () => document.visibilityState === 'visible' && check()
    document.addEventListener('visibilitychange', vis)
    return () => (off(), document.removeEventListener('visibilitychange', vis))
  }, [openTx])

  // Privacy: block screenshots / recent-apps preview (Android), chosen in Settings → Privacy
  useEffect(() => {
    setSecureScreen(!!d.settings.secureScreen)
    setHaptics(d.settings.haptics !== false)
  }, [d.settings.secureScreen])

  // 💧 Water tracker: one sheet for the whole app (card, More menu, reminders open it)
  const [waterOpen, setWaterOpen] = useState(false)
  useEffect(() => {
    const open = () => setWaterOpen(true)
    window.addEventListener('mony-water', open)
    let off: (() => void) | undefined
    listenWaterActions(open, (ml) => toast(`+${ml} ml water logged`, '💧')).then((f) => (off = f))
    return () => (window.removeEventListener('mony-water', open), off?.())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // phones: (re)schedule the daily reminders when the settings change
  const waterKey = JSON.stringify(d.settings.water ?? null)
  useEffect(() => {
    scheduleWaterReminders(waterSettings(d.settings)).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waterKey])
  // website / computer: remind while open (smart: skips if you drank recently or reached the goal)
  useEffect(() => {
    const t = setInterval(async () => {
      const w = waterSettings(dRef.current.settings)
      if (!w.reminders.on) return
      const logs = await db.water.where('at').above(Date.now() - 864e5).toArray()
      if (dueWebReminder(w, logs)) notify('💧 Time for water', 'Tap to open Money Note and log a glass.', 'water')
    }, 60000)
    return () => clearInterval(t)
  }, [])

  // the pop-up's category buttons follow what I use most
  useEffect(() => {
    if (!canNativeCapture()) return
    const t = setTimeout(() => pushCaptureConfig(d), 2000)
    return () => clearTimeout(t)
  }, [d])

  // Shared spaces: live subscription + publish my shared items when my data changes
  const spaceList = useLiveQuery(() => db.spaces.toArray(), []) ?? []
  const spaceSig = spaceList.map((s) => `${s.id}:${s.keyVersion}:${!!s.key}`).join(',')
  useEffect(() => {
    const subs = spaceList.filter((s) => !s.demo && s.key !== undefined).map((s) => subscribeSpace(s))
    return () => subs.forEach((u) => u())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spaceSig])
  useEffect(() => {
    if (!spaceList.length) return
    const t = setTimeout(async () => {
      for (const s of await db.spaces.toArray()) await publish(s, d).catch(() => {})
    }, 3000)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, spaceList.map((s) => JSON.stringify([s.sharing, s.mine, s.keyVersion, !!s.key])).join('|')])
  // brand-new members wait for the key: subscribe even before they have one
  useEffect(() => {
    const waiting = spaceList.filter((s) => !s.demo && !s.key).map((s) => subscribeSpace(s))
    return () => waiting.forEach((u) => u())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spaceSig])

  // joining a space from an invite link (?join=SPACE.TOKEN) or the "Join with link" sheet
  const [joinReq, setJoinReq] = useState<string | null>(() => new URLSearchParams(location.search).get('join'))
  useEffect(() => {
    if (new URLSearchParams(location.search).has('join')) history.replaceState(null, '', location.pathname)
    const h = (e: Event) => setJoinReq((e as CustomEvent<string>).detail)
    window.addEventListener('mony-join', h)
    return () => window.removeEventListener('mony-join', h)
  }, [])
  useEffect(() => {
    if (!joinReq) return
    const [sid, token] = joinReq.split('.')
    setJoinReq(null)
    if (!sid || !token) return toast('This invite link is not valid', '⚠️')
    if ((d.settings.session as { mode?: string } | null)?.mode !== 'account') return toast('Sign in to an account (More → Profile), then open the invite again', '🔐')
    confirmDialog({ title: 'Join shared space?', text: 'You will choose what you share before anything is sent. Shared data is end-to-end encrypted.', ok: 'Join' }).then(async (ok) => {
      if (!ok) return
      try {
        const s = await joinSpace(sid, token, await myDisplayName())
        toast(`Joined ${s.name}`, '✅')
        ui.push('space', { id: s.id })
      } catch (e) {
        toast((e as Error).message, '⚠️')
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joinReq])

  // Windows app: tray menu / desktop widget actions (Add expense, Add income, Scan receipt)
  useEffect(() => {
    const el = (window as unknown as { electron?: { onAction: (cb: (h: string) => void) => () => void } }).electron
    if (!el) return
    return el.onAction((href) => {
      const q = new URLSearchParams(href.replace(/^\?/, ''))
      const t = q.get('new')
      if (t && ['expense', 'income', 'deposit', 'withdrawal', 'saving', 'transfer'].includes(t)) {
        openTx({ type: t as never, skipPicker: !!q.get('scan') })
        if (q.get('scan')) setTimeout(() => document.querySelector<HTMLInputElement>('input[type=file][accept*="pdf"]')?.click(), 600)
      }
    })
  }, [openTx])

  // notification center: automatic reminders from my own data (debounced), news from the admin
  const dRef = useRef(d)
  dRef.current = d
  useEffect(() => {
    const t = setTimeout(() => runAutoNotices(dRef.current), 2500)
    return () => clearTimeout(t)
  }, [d])
  useEffect(() => {
    const first = setTimeout(syncAdminNotices, 4000)
    const hourly = setInterval(() => (runAutoNotices(dRef.current), syncAdminNotices()), 60 * 60 * 1000)
    return () => (clearTimeout(first), clearInterval(hourly))
  }, [])

  // today's water (for the home-screen widgets)
  const waterToday = useLiveQuery(() => {
    const s = new Date()
    s.setHours(0, 0, 0, 0)
    return db.water.where('at').aboveOrEqual(s.getTime()).toArray()
  }, [])
  // widget snapshot for native home-screen widgets (iOS/Android/desktop read this JSON)
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const snap = JSON.stringify(widgetSnapshot(d.widgets, d))
        localStorage.setItem('widget-snapshot', snap)
        ;(window as unknown as { MonyWidgets?: { update: (s: string) => void } }).MonyWidgets?.update(snap)
        // phone home-screen widgets (Android + iPhone), with today's water
        const ws = waterSettings(d.settings)
        const ml = (waterToday ?? []).reduce((s, x) => s + x.ml, 0)
        const home = JSON.stringify({
          ...homeSummary(d, !!d.settings.widgetHide),
          ...widgetExtras(d, !!d.settings.widgetHide),
          custom: phoneWidgets(d, !!d.settings.widgetHide),
          water: ws.show ? { ml, goal: ws.goal, unit: ws.unit, quick: ws.sizes[0] ?? 250, day: dayKey(todayISO()), text: `${fmtWater(ml, ws.unit)} / ${fmtWater(ws.goal, ws.unit)}`, pct: Math.min(1, ml / ws.goal) } : null,
        })
        pushWidgetData(home)
        pushIosWidget(home)
      } catch {
        /* ignore */
      }
    }, 800)
    return () => clearTimeout(t)
  }, [d, waterToday])

  // phones: schedule bills, money due, planned payments, daily log & weekly summary ON the phone (arrive when closed)
  useEffect(() => {
    migrateNotifDefaults(d.settings).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    const t = setTimeout(() => scheduleAll(d).catch(() => {}), 3000)
    return () => clearTimeout(t)
  }, [d])
  // also on start and every time the app comes back, whatever else is changing (a busy data stream
  // could keep postponing the 3-second wait above, while water reminders schedule on their own)
  const latest = useRef(d)
  latest.current = d
  useEffect(() => {
    const go = () => scheduleAll(latest.current, true).catch(() => {})
    const t = setTimeout(go, 4000)
    const vis = () => document.visibilityState === 'visible' && go()
    document.addEventListener('visibilitychange', vis)
    return () => (clearTimeout(t), document.removeEventListener('visibilitychange', vis))
  }, [])
  // website / computer: daily log reminder while open
  useEffect(() => {
    const p = notifPrefs(d.settings)
    if (!kindPref(p, 'daily').on) return
    const t = setInterval(() => {
      const now = new Date()
      const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
      const key = 'reminded-' + now.toDateString() + '-' + hm
      if (dailyTimes(p).includes(hm) && !localStorage.getItem(key)) {
        localStorage.setItem(key, '1')
        notify('Money Note', "Did you record today's spending? ✍️", 'daily')
      }
    }, 30000)
    return () => clearInterval(t)
  }, [d.settings])

  // Ctrl+V a bank message anywhere → capture
  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      const t = e.target as HTMLElement
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') return
      const text = e.clipboardData?.getData('text')
      if (!text) return
      const r = await ingest(text, 'paste')
      if (r.status === 'inbox') {
        toast('Transaction detected — check your Inbox', '⚡')
        ui.push('inbox')
      } else if (r.status === 'saved') toast('Recorded automatically', '⚡')
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [toast, ui])

  // Keyboard shortcuts on desktop: N = new, 1-4 = tabs, B = blur
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || ui.txDraft || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'n' || e.key === 'N') (e.preventDefault(), openTx())
      if (e.key === 'b' || e.key === 'B') togglePrivacy()
      const i = ['1', '2', '3', '4', '5'].indexOf(e.key)
      if (i >= 0) setTab(TABS[i].id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [openTx, setTab, togglePrivacy, ui.txDraft])

  // Shake phone → privacy blur
  useEffect(() => {
    if (d.settings.shakeBlur === false) return
    let last = 0
    let lx = 0,
      ly = 0,
      lz = 0
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity
      if (!a || a.x == null || a.y == null || a.z == null) return
      const delta = Math.abs(a.x - lx) + Math.abs(a.y - ly) + Math.abs(a.z - lz)
      lx = a.x
      ly = a.y
      lz = a.z
      if (delta > 38 && Date.now() - last > 1200) {
        last = Date.now()
        togglePrivacy()
      }
    }
    window.addEventListener('devicemotion', onMotion)
    return () => window.removeEventListener('devicemotion', onMotion)
  }, [d.settings.shakeBlur, togglePrivacy])

  // Drag & drop a receipt onto the window → open new transaction and scan
  useEffect(() => {
    const over = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        e.preventDefault()
        setDragging(true)
      }
    }
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setDragging(false)
    }
    const drop = (e: DragEvent) => {
      e.preventDefault()
      setDragging(false)
      const f = e.dataTransfer?.files?.[0]
      if (f) {
        openTx({ skipPicker: true })
        setTimeout(() => window.dispatchEvent(new CustomEvent('mony-scan', { detail: f })), 450)
      }
    }
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [openTx])

  const top = stack[stack.length - 1]
  // Tabs stay alive once drawn (React <Activity>): switching only shows/hides them, so it is instant and
  // keeps each tab's scroll position. The other tabs are drawn in the background shortly after start-up.
  const [drawn, setDrawn] = useState<Tab[]>([tab])
  if (!drawn.includes(tab)) setDrawn([...drawn, tab])
  useEffect(() => {
    const idle = (cb: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(cb, { timeout: 2500 }) : setTimeout(cb, 1200))
    const t = setTimeout(() => idle(() => setDrawn(TABS.map((x) => x.id))), 1400)
    return () => clearTimeout(t)
  }, [])
  const screenFor = (t: Tab) => (t === 'tracking' ? <Tracking d={d} /> : t === 'overview' ? <Overview d={d} /> : t === 'budgets' ? <Budgets d={d} /> : t === 'friends' ? <Friends d={d} /> : <More d={d} />)

  return (
    <div className="shell">
      {desktop && <Sidebar d={d} />}
      <main className="stage">
        {/* one layer per tab; only the current one is visible (it eases in with a short CSS animation) */}
        <motion.div
          className="tab-host"
          animate={{ opacity: top ? 0.55 : 1, scale: top ? 0.97 : 1, x: top ? (desktop ? 0 : '-22%') : 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        >
          {TABS.filter((t) => drawn.includes(t.id)).map((t) => (
            <Activity key={t.id} mode={tab === t.id ? 'visible' : 'hidden'}>
              <div className="tab-layer">{screenFor(t.id)}</div>
            </Activity>
          ))}
        </motion.div>
        {/* keyed by tab: switching tabs drops pushed screens at once instead of sliding them over the new tab */}
        <AnimatePresence key={'stack-' + tab} initial={false}>
          {stack.map((r) => (
            <motion.div
              key={r.key}
              style={{ position: 'absolute', inset: 0, zIndex: 5, boxShadow: '-20px 0 50px rgba(0,0,0,.25)' }}
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 40 }}
              drag={desktop ? false : 'x'}
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={{ left: 0, right: 0.8 }}
              dragDirectionLock
              onDragEnd={(_, i) => {
                if (i.offset.x > 110 || i.velocity.x > 600) ui.pop()
              }}
            >
              <RouteView r={r} d={d} />
            </motion.div>
          ))}
        </AnimatePresence>
      </main>
      {plan && <AdBar plan={plan} />}
      {!desktop && <TabBar d={d} />}
      <AppBanner stores={remote?.stores} />
      <TxSheet />
      <DonatePrompt open={askDonate} onClose={() => setAskDonate(false)} />
      <CaptureTutorial d={d} open={capTut} onClose={() => setCapTut(false)} />
      <WaterSheet d={d} open={waterOpen} onClose={() => setWaterOpen(false)} />
      <ScanBridge />
      <ConfirmHost />
      <BillSheetHost d={d} />
      <AnimatePresence>
        {dragging && (
          <motion.div
            className="backdrop"
            style={{ zIndex: 400, display: 'grid', placeItems: 'center' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <div className="card glassy center" style={{ padding: 40, border: '2px dashed var(--accent)' }}>
              <div style={{ fontSize: 50 }}>🧾</div>
              <div style={{ fontWeight: 700, fontSize: 20 }}>Drop receipt or PDF to scan</div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>{locked && <LockScreen hash={d.settings.pin as StoredPin | string}onUnlock={() => setLocked(false)} />}</AnimatePresence>
      <AnimatePresence>
        {remote?.announcement?.text && hiddenAnn !== remote.announcement.id && (
          <motion.div
            className="announce glass"
            initial={{ y: -80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -80, opacity: 0 }}
            transition={spring}
            style={{ '--c': remote.announcement.tone === 'warning' ? 'var(--orange)' : remote.announcement.tone === 'success' ? 'var(--green)' : 'var(--accent)' } as React.CSSProperties}
          >
            <span style={{ fontSize: 20 }}>{remote.announcement.tone === 'warning' ? '⚠️' : remote.announcement.tone === 'success' ? '🎉' : '📣'}</span>
            <span className="grow">{remote.announcement.text}</span>
            <button
              aria-label="Dismiss"
              onClick={() => {
                localStorage.setItem('ann-dismissed', remote.announcement!.id)
                setHiddenAnn(remote.announcement!.id)
              }}
            >
              <Icon name="close" size={18} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      {(remote?.maintenance?.on || (remote?.minVersion && versionLess(APP_VERSION, remote.minVersion))) && (
        <div className="lock" style={{ zIndex: 790 }}>
          <div className="card center" style={{ maxWidth: 380, padding: 28 }}>
            <Logo size={64} />
            <h3 style={{ margin: '14px 0 8px' }}>{remote.maintenance?.on ? 'Quick maintenance' : 'Update required'}</h3>
            <p className="muted" style={{ lineHeight: 1.5, margin: 0 }}>
              {remote.maintenance?.on
                ? remote.maintenance.message || "We're improving Money Note. Your data is safe on this device. Please check back in a few minutes."
                : 'A new version of Money Note is available with important fixes. Please update to continue.'}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

/** Bridges drag-and-drop files into the open transaction sheet's scanner */
function ScanBridge() {
  useEffect(() => {
    const h = (e: Event) => {
      const f = (e as CustomEvent<File>).detail
      const input = document.querySelector<HTMLInputElement>('input[type=file][accept*="pdf"]')
      if (!input) return
      const dt = new DataTransfer()
      dt.items.add(f)
      input.files = dt.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
    }
    window.addEventListener('mony-scan', h)
    return () => window.removeEventListener('mony-scan', h)
  }, [])
  return null
}

function RouteView({ r, d }: { r: Route; d: AppData }) {
  const id = r.params?.id as number
  const map: Record<Route['name'], ReactNode> = {
    accounts: <Accounts d={d} add={!!r.params?.add} />,
    account: <AccountDetail d={d} id={id} />,
    categories: <Categories d={d} />,
    category: <CategoryDetail d={d} id={id} />,
    goals: <Goals d={d} />,
    planned: <BillsScreen d={d} />,
    bills: <BillsScreen d={d} />,
    settings: <General d={d} />,
    notifications: <NotifySettings d={d} />,
    data: <DataScreen d={d} />,
    privacy: <Privacy d={d} />,
    importexport: <ImportExport />,
    about: <About />,
    inbox: <Inbox d={d} />,
    'capture-setup': <CaptureSetup d={d} />,
    subscriptions: <BillsScreen d={d} />,
    month: <MonthBalance d={d} />,
    safe: <SafeDetail d={d} />,
    photos: <Photos d={d} />,
    profile: <ProfileScreen d={d} />,
    support: <Support d={d} />,
    donate: <DonateScreen />,
    pro: <ProScreen d={d} plan={planFromData(d.settings, d.txs, planConfig())} />,
    widgets: <WidgetsScreen d={d} />,
    person: <PersonDetail d={d} id={id} />,
    space: <SpaceDetail d={d} id={String(r.params?.id ?? '')} />,
    legal: <LegalScreen doc={r.params?.doc === 'terms' ? 'terms' : 'privacy'} />,
    alerts: <AlertsScreen d={d} />,
    investments: <InvestmentsScreen d={d} />,
    quickadd: <QuickAddGuide />,
  }
  return <>{map[r.name]}</>
}

function TabBar({ d }: { d: AppData }) {
  const { tab, setTab } = useUI()
  const idx = Math.max(0, TABS.findIndex((t) => t.id === tab))
  // the highlight moves at once (its own tiny render); the new screen renders right after, in the background
  const [sel, setSel] = useState(idx)
  useEffect(() => setSel(idx), [idx])
  return (
    <nav className="tabbar glass" aria-label="Main">
      {/* one indicator, moved with a CSS transform transition: it runs on the compositor,
          so it stays smooth even while the next screen is being drawn */}
      <span className="tab-ind" aria-hidden="true" style={{ transform: `translateX(${sel * 100}%)` }} />
      {TABS.map((t, i) => (
        <button
          key={t.id}
          className={`tab${sel === i ? ' active' : ''}`}
          onClick={() => {
            if (sel === i && tab === t.id) return
            flushSync(() => setSel(i))
            setTab(t.id)
          }}
          aria-current={tab === t.id ? 'page' : undefined}
        >
          <motion.span animate={{ y: sel === i ? -1 : 0, scale: sel === i ? 1.08 : 1 }} whileTap={{ scale: 0.86 }} transition={spring} style={{ display: 'grid' }}>
            <Icon name={t.icon} />
          </motion.span>
          {t.label}
          {t.id === 'more' && d.inbox.length > 0 && <span className="badge">{d.inbox.length}</span>}
        </button>
      ))}
    </nav>
  )
}

function Sidebar({ d }: { d: AppData }) {
  const { tab, setTab, openTx, push, privacy, togglePrivacy } = useUI()
  return (
    <aside className="sidebar glass">
      <div className="brand">
        <Logo size={38} /> Money Note
      </div>
      {TABS.map((t, i) => (
        <button key={t.id} className={`side-item${tab === t.id ? ' active' : ''}`} onClick={() => setTab(t.id)} title={`${t.label} (${i + 1})`}>
          {tab === t.id && <motion.span layoutId="sidehl" className="tab-hl" transition={spring} />}
          <Icon name={t.icon} /> {t.label}
        </button>
      ))}
      <button className="side-item" onClick={() => push('inbox')}>
        <Icon name="inbox" /> Capture Inbox {d.inbox.length > 0 && <span className="badge">{d.inbox.length}</span>}
      </button>
      <button className="side-item" onClick={() => push('bills')}>
        <Icon name="repeat" /> Bills & subscriptions {billsSoon(d) > 0 && <span className="badge">{billsSoon(d)}</span>}
      </button>
      <button className="side-item" onClick={() => push('goals')}>
        <Icon name="flag" /> Saving Goals
      </button>
      <button className="side-item" onClick={() => push('investments')}>
        <Icon name="trend" /> Investments
      </button>
      <button className="side-item" onClick={() => push('alerts')}>
        <Icon name="bell" /> Notifications
      </button>
      <button className="side-item" onClick={() => push('widgets')}>
        <Icon name="budgets" /> Widgets
      </button>
      <div className="side-foot">
        <button className="side-item" onClick={() => push('profile')} style={{ height: 58, gap: 12 }}>
          <Avatar profile={(d.settings.profile as Profile) ?? {}} size={34} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text)' }}>{((d.settings.profile as Profile)?.name) || 'Profile'}</span>
        </button>
        <button className="side-item" onClick={togglePrivacy}>
          <Icon name={privacy ? 'eyeOff' : 'eye'} /> {privacy ? 'Show amounts' : 'Hide amounts'}
        </button>
        <motion.button whileTap={{ scale: 0.96 }} whileHover={{ y: -2 }} className="side-add" onClick={() => openTx()} title="New transaction (N)">
          <Icon name="plus" stroke={2.6} /> New transaction
        </motion.button>
      </div>
    </aside>
  )
}

function LockScreen({ hash, onUnlock }: { hash: StoredPin | string; onUnlock: () => void }) {
  const [pin, setPin] = useState('')
  const [err, setErr] = useState(0)
  // lockout after repeated wrong PINs: 5 → 30 s, 8 → 5 min, 10+ → 30 min (survives reloads)
  const [lockedUntil, setLockedUntil] = useState(() => Number(localStorage.getItem('pin-lock-until') ?? 0))
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (lockedUntil <= Date.now()) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [lockedUntil])
  const wait = Math.max(0, Math.ceil((lockedUntil - now) / 1000))
  useEffect(() => {
    if (pin.length !== 4 || wait > 0) return
    checkPin(pin, hash).then((ok) => {
      if (ok) {
        localStorage.removeItem('pin-fails')
        localStorage.removeItem('pin-lock-until')
        onUnlock()
        return
      }
      const fails = Number(localStorage.getItem('pin-fails') ?? 0) + 1
      localStorage.setItem('pin-fails', String(fails))
      const secs = fails >= 10 ? 1800 : fails >= 8 ? 300 : fails >= 5 ? 30 : 0
      if (secs) {
        const until = Date.now() + secs * 1000
        localStorage.setItem('pin-lock-until', String(until))
        setLockedUntil(until)
        setNow(Date.now())
      }
      setErr((e) => e + 1)
      setPin('')
    })
  }, [pin, hash, onUnlock, wait])
  return (
    <motion.div className="lock" initial={{ opacity: 1 }} exit={{ opacity: 0, scale: 1.05 }} transition={{ duration: 0.35 }}>
      <div className="center" style={{ width: 300 }}>
        <div style={{ fontSize: 44 }}>🔒</div>
        <div style={{ fontSize: 22, fontWeight: 700, margin: '8px 0 20px' }}>{wait > 0 ? `Too many tries · wait ${wait}s` : 'Enter PIN'}</div>
        <motion.div key={err} animate={err ? { x: [0, -14, 14, -10, 10, 0] } : {}} className="hstack" style={{ justifyContent: 'center', gap: 16, marginBottom: 30 }}>
          {[0, 1, 2, 3].map((i) => (
            <motion.i key={i} animate={{ scale: pin.length > i ? 1.2 : 1 }} style={{ width: 14, height: 14, borderRadius: '50%', background: pin.length > i ? 'var(--text)' : 'var(--card-3)' }} />
          ))}
        </motion.div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k, i) =>
            k ? (
              <motion.button
                key={i}
                whileTap={{ scale: 0.88 }}
                disabled={wait > 0}
                onClick={() => setPin((p) => (k === '⌫' ? p.slice(0, -1) : (p + k).slice(0, 4)))}
                style={{ height: 72, borderRadius: '50%', background: 'var(--card-2)', fontSize: 28, fontWeight: 500 }}
              >
                {k}
              </motion.button>
            ) : (
              <span key={i} />
            ),
          )}
        </div>
      </div>
    </motion.div>
  )
}
