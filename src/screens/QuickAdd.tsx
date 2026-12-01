import { Capacitor } from '@capacitor/core'
import { motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { Screen, Segmented, Toggle } from '../components/ui'
import { canNativeCapture, lockBarOn, setLockBar } from '../lib/nativeCapture'
import { iosWidgetLink, type WidgetLink } from '../lib/iosWidget'
import { useUI } from '../store'

/** "Quick add shortcuts": every way to record a spending in seconds, without going into the app */
export function QuickAddGuide() {
  const { openTx, toast } = useUI()
  const [bar, setBar] = useState(false)
  const [link, setLink] = useState<{ state: WidgetLink; group?: string; seen?: number | null } | null>(null)
  useEffect(() => {
    if (canNativeCapture()) lockBarOn().then(setBar)
    iosWidgetLink().then(setLink)
  }, [])
  const plat = Capacitor.getPlatform()
  const [p, setP] = useState<'iphone' | 'android' | 'computer'>(plat === 'ios' ? 'iphone' : plat === 'android' ? 'android' : /iphone|ipad/i.test(navigator.userAgent) ? 'iphone' : /android/i.test(navigator.userAgent) ? 'android' : 'computer')

  const Card = ({ e, t, sub, steps, best }: { e: string; t: string; sub: string; steps: React.ReactNode[]; best?: boolean }) => (
    <motion.div className={`qa-card${best ? ' best' : ''}`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
      <div className="qa-head">
        <span className="qa-e">{e}</span>
        <div>
          <b>
            {t} {best && <span className="new-tag">BEST</span>}
          </b>
          <small>{sub}</small>
        </div>
      </div>
      <ol>
        {steps.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ol>
    </motion.div>
  )

  return (
    <Screen title="Quick add shortcuts" back pushed>
      <div className="qa-hero">
        <motion.div className="qa-flow" initial="h" animate="s" variants={{ h: {}, s: { transition: { staggerChildren: 0.25 } } }}>
          {['💸 How much?', '🏷️ Which category?', '📝 Note (optional)', '✅ Saved'].map((x) => (
            <motion.span key={x} variants={{ h: { opacity: 0, y: 10 }, s: { opacity: 1, y: 0 } }}>
              {x}
            </motion.span>
          ))}
        </motion.div>
        <p className="muted">Record a spending in seconds — without opening Money Note. It appears in the app automatically.</p>
      </div>
      <div className="mb">
        <Segmented
          value={p}
          onChange={setP}
          options={[
            { value: 'iphone', label: 'iPhone' },
            { value: 'android', label: 'Android' },
            { value: 'computer', label: 'Computer' },
          ]}
        />
      </div>

      {p === 'iphone' && link && link.state !== 'n/a' && (
        <div className={`qa-link ${link.state === 'ok' ? 'ok' : 'bad'}`}>
          <b>{link.state === 'ok' ? '✅ Widgets are connected' : link.state === 'not-seen' ? '⏳ Widgets not checked in yet' : '⚠️ Widgets can\'t reach Money Note'}</b>
          <span>
            {link.state === 'ok' && <>Entries from widgets and the Lock Screen arrive when you open the app. Last seen {new Date(link.seen!).toLocaleString()}.</>}
            {link.state === 'not-seen' && <>Add any Money Note widget to your Home Screen, wait a few seconds, then come back here.</>}
            {(link.state === 'no-group' || link.state === 'other-group') && (
              <>
                This install has no shared storage between the app and its widgets, so widgets show “Turn on…” / default categories and anything saved on them never reaches the app. That comes from how the app was signed: reinstall it with a tool that keeps <b>App Groups</b> (for example AltStore or SideStore with your Apple ID), then open the app once. Siri, Back Tap and the Action Button still work — they save inside the app.
              </>
            )}
            {link.state === 'old-app' && <>Update the Money Note app to check this.</>}
          </span>
          {link.group && <small>Group: {link.group}</small>}
        </div>
      )}
      {p === 'iphone' && (
        <>
          <Card
            best
            e="🔒"
            t="Lock Screen widgets"
            sub="Add money in one tap, right from the Lock Screen"
            steps={[
              <>
                Long-press the Lock Screen → <b>Customize</b> → <b>Lock Screen</b> → tap the widget area.
              </>,
              <>
                Pick <b>Money Note</b>: <b>Spend</b>, <b>Income</b>, <b>Scan</b>, <b>Favourite category</b>, <b>Water</b>, <b>Next bill</b>, <b>One-tap usual</b>, <b>Today</b>, <b>Safe to spend</b>.
              </>,
              <>Spend / Income / Scan open Money Note straight at the amount (iPhone always opens the app from a Lock Screen widget). The 💧 Water ring and ⚡ One-tap usual save without opening. For a pop-up without the app, use the buttons below.</>,
            ]}
          />
          <Card
            best
            e="👆"
            t="Back Tap — tap the back of your iPhone twice"
            sub="Asks the amount, the category and a note, right where you are"
            steps={[
              <>
                Open the <b>Shortcuts</b> app → <b>+</b> → search <b>Money Note</b> → choose <b>Add expense</b> → <b>Done</b>.
              </>,
              <>
                Open <b>Settings → Accessibility → Touch → Back Tap → Double Tap</b>.
              </>,
              <>
                Pick your <b>Add expense</b> shortcut. Tap the back of the phone twice to try it.
              </>,
            ]}
          />
          <Card e="🔘" t="Action Button (iPhone 15 Pro and newer)" sub="Press and hold the side button" steps={[<>Settings → <b>Action Button</b> → swipe to <b>Shortcut</b>.</>, <>Choose <b>Money Note → Add expense</b>.</>]} />
          <Card e="🗣️" t="Siri" sub="Hands-free, no setup" steps={[<>Say “<b>Hey Siri, add expense in Money Note</b>” (or “Money Note income”).</>]} />
          <Card
            best
            e="🎛️"
            t="Lock Screen & Control Center buttons (iOS 18)"
            sub="A pop-up asks how much → which category. Money Note stays closed."
            steps={[
              <>
                Lock Screen: long-press → <b>Customize</b> → <b>Lock Screen</b> → tap the <b>flashlight</b> or <b>camera</b> button → <b>−</b> → <b>+</b> → search <b>Money Note</b> → <b>Add expense</b>.
              </>,
              <>
                Control Center: swipe down from the top-right → <b>+</b> → <b>Add a Control</b> → <b>Money Note</b>: <b>Add expense</b>, <b>Add income</b>, <b>Log water</b>.
              </>,
            ]}
          />
          <Card
            best
            e="🔢"
            t="Keypad widget — type the amount on the Home Screen"
            sub="iOS 17+: tap the numbers, pick a category, Save. The app never opens."
            steps={[<>Long-press the Home Screen → <b>Edit</b> → <b>Add Widget</b> → <b>Money Note</b> → <b>Quick entry (keypad)</b> (large = full keypad, medium = +1/+5/+10/+50).</>]}
          />
          <Card
            best
            e="🧩"
            t="Home-screen widgets"
            sub="Long-press the home screen → + → Money Note"
            steps={[
              <>
                <b>One-tap usual</b> — your frequent entries (☕ Coffee 15). One tap saves them, the app stays closed.
              </>,
              <>
                <b>Favourite categories</b> — tap 🛒 Groceries, type the amount, done.
              </>,
              <>
                <b>Quick add</b>, <b>Today</b>, <b>Budgets</b>, <b>Recent</b>, <b>This week</b>, <b>Friends</b>, <b>Saving goal</b>, <b>Balance</b>, <b>Streak</b>, <b>Water</b> — plus Lock Screen gauges.
              </>,
            ]}
          />
          <Card e="📱" t="Home-screen icon" sub="An “Add expense” icon next to your apps" steps={[<>In Shortcuts, long-press <b>Add expense</b> → <b>Share</b> → <b>Add to Home Screen</b>.</>, <>Or add the <b>Money Note</b> widget and tap its <b>+</b>.</>]} />
        </>
      )}

      {p === 'android' && (
        <>
          <motion.div className="qa-card best" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
            <div className="qa-head">
              <span className="qa-e">🔒</span>
              <div className="grow">
                <b>
                  Quick add on the lock screen <span className="new-tag">NEW</span>
                </b>
                <small>A quiet bar with 💸 Expense · 💰 Income · 💧 Water — works without unlocking. Shows only today's total, never balances.</small>
              </div>
              {canNativeCapture() ? (
                <Toggle
                  on={bar}
                  onChange={async (on) => {
                    await setLockBar(on)
                    setBar(on)
                    toast(on ? 'Quick add bar is on — check your lock screen' : 'Quick add bar removed', '🔒')
                  }}
                />
              ) : (
                <small className="muted">In the Android app</small>
              )}
            </div>
          </motion.div>
          <Card
            e="🧩"
            t="Quick Settings tiles — also on the lock screen"
            sub="Swipe down from the top, even when the phone is locked"
            steps={[
              <>Swipe down twice → ✏️ <b>Edit</b>.</>,
              <>
                Drag in Money Note tiles: <b>Add expense</b>, <b>Add income</b>, <b>Water</b> (+1 glass in one tap), <b>Scan receipt</b>, <b>Next bill</b>.
              </>,
              <>Some phones (Samsung, tablets) also let you put Money Note widgets right on the lock screen.</>,
            ]}
          />
          <Card
            best
            e="⚡"
            t="Quick Settings tile"
            sub="Swipe down from the top — one tap, from any app"
            steps={[<>Swipe down twice from the top of the screen → tap ✏️ <b>Edit</b>.</>, <>Drag <b>Add expense</b> (Money Note) into your tiles.</>, <>Tap it any time: a small pop-up asks the amount, category and note.</>]}
          />
          <Card
            e="🧩"
            t="Widgets"
            sub="Long-press the home screen → Widgets → Money Note"
            steps={[
              <>
                <b>One-tap usual</b> — your frequent entries; one tap saves them.
              </>,
              <>
                <b>Favourite categories</b> — tap a category, type the amount.
              </>,
              <>
                <b>Quick add</b> (+ Expense / + Income), <b>Today & recent</b>, <b>Water</b>, <b>Safe to spend</b>, <b>Summary</b>.
              </>,
            ]}
          />
          <Card e="📲" t="Long-press the app icon" sub="Add expense / Add income shortcuts" steps={[<>Long-press the <b>Money Note</b> icon → <b>Add expense</b>.</>, <>Tip: drag that shortcut onto the home screen for a one-tap icon.</>]} />
          <Card
            e="👆"
            t="Tap the back of your phone"
            sub="Pixel “Quick Tap”, Samsung “Back Tap” (Good Lock → RegiStar)"
            steps={[<>Pixel: Settings → System → Gestures → <b>Quick Tap</b> → Open app → <b>Money Note</b>.</>, <>Samsung: Good Lock → <b>RegiStar</b> → Back-Tap action → choose the <b>Add expense</b> shortcut.</>]}
          />
          <Card e="📩" t="Automatic" sub="Bank SMS & payment apps ask “what was it for?”" steps={[<>More → Capture Inbox → ⚙️ → set up automatic capture.</>]} />
        </>
      )}

      {p === 'computer' && (
        <>
          <Card best e="⌨️" t="Keyboard: press N" sub="Anywhere in Money Note" steps={[<>Press <b>N</b> for a new transaction, type the amount, pick the category, Enter.</>]} />
          <Card e="🖥️" t="Windows tray" sub="Right-click the Money Note icon near the clock" steps={[<>Choose <b>Add expense</b> or <b>Add income</b>.</>, <>Or turn on the <b>Desktop widget</b> from the same menu.</>]} />
          <Card e="📋" t="Paste a bank message" sub="Ctrl + V anywhere in the app" steps={[<>Copy a bank SMS or e-mail and press <b>Ctrl + V</b> — it's detected automatically.</>]} />
        </>
      )}

      <button className="btn primary block mt" onClick={() => openTx({ type: 'expense' })}>
        Try it now: add an expense
      </button>
    </Screen>
  )
}
