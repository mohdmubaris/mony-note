import { Capacitor } from '@capacitor/core'
import { motion } from 'framer-motion'
import { useState } from 'react'
import { Screen, Segmented } from '../components/ui'
import { useUI } from '../store'

/** "Quick add shortcuts": every way to record a spending in seconds, without going into the app */
export function QuickAddGuide() {
  const { openTx } = useUI()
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
        <p className="muted">Record a spending in seconds — without opening Mony Note. It appears in the app automatically.</p>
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

      {p === 'iphone' && (
        <>
          <Card
            best
            e="👆"
            t="Back Tap — tap the back of your iPhone twice"
            sub="Asks the amount, the category and a note, right where you are"
            steps={[
              <>
                Open the <b>Shortcuts</b> app → <b>+</b> → search <b>Mony Note</b> → choose <b>Add expense</b> → <b>Done</b>.
              </>,
              <>
                Open <b>Settings → Accessibility → Touch → Back Tap → Double Tap</b>.
              </>,
              <>
                Pick your <b>Add expense</b> shortcut. Tap the back of the phone twice to try it.
              </>,
            ]}
          />
          <Card e="🔘" t="Action Button (iPhone 15 Pro and newer)" sub="Press and hold the side button" steps={[<>Settings → <b>Action Button</b> → swipe to <b>Shortcut</b>.</>, <>Choose <b>Mony Note → Add expense</b>.</>]} />
          <Card e="🗣️" t="Siri" sub="Hands-free, no setup" steps={[<>Say “<b>Hey Siri, add expense in Mony Note</b>” (or “Mony Note income”).</>]} />
          <Card
            e="🎛️"
            t="Control Center & Lock Screen (iOS 18)"
            sub="One tap from anywhere"
            steps={[<>Open Control Center → long-press → <b>Add a Control</b>.</>, <>Search <b>Shortcuts</b> → pick your <b>Add expense</b> shortcut.</>]}
          />
          <Card
            best
            e="🧩"
            t="Home-screen widgets"
            sub="Long-press the home screen → + → Mony Note"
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
          <Card e="📱" t="Home-screen icon" sub="An “Add expense” icon next to your apps" steps={[<>In Shortcuts, long-press <b>Add expense</b> → <b>Share</b> → <b>Add to Home Screen</b>.</>, <>Or add the <b>Mony Note</b> widget and tap its <b>+</b>.</>]} />
        </>
      )}

      {p === 'android' && (
        <>
          <Card
            best
            e="⚡"
            t="Quick Settings tile"
            sub="Swipe down from the top — one tap, from any app"
            steps={[<>Swipe down twice from the top of the screen → tap ✏️ <b>Edit</b>.</>, <>Drag <b>Add expense</b> (Mony Note) into your tiles.</>, <>Tap it any time: a small pop-up asks the amount, category and note.</>]}
          />
          <Card
            e="🧩"
            t="Widgets"
            sub="Long-press the home screen → Widgets → Mony Note"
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
          <Card e="📲" t="Long-press the app icon" sub="Add expense / Add income shortcuts" steps={[<>Long-press the <b>Mony Note</b> icon → <b>Add expense</b>.</>, <>Tip: drag that shortcut onto the home screen for a one-tap icon.</>]} />
          <Card
            e="👆"
            t="Tap the back of your phone"
            sub="Pixel “Quick Tap”, Samsung “Back Tap” (Good Lock → RegiStar)"
            steps={[<>Pixel: Settings → System → Gestures → <b>Quick Tap</b> → Open app → <b>Mony Note</b>.</>, <>Samsung: Good Lock → <b>RegiStar</b> → Back-Tap action → choose the <b>Add expense</b> shortcut.</>]}
          />
          <Card e="📩" t="Automatic" sub="Bank SMS & payment apps ask “what was it for?”" steps={[<>More → Capture Inbox → ⚙️ → set up automatic capture.</>]} />
        </>
      )}

      {p === 'computer' && (
        <>
          <Card best e="⌨️" t="Keyboard: press N" sub="Anywhere in Mony Note" steps={[<>Press <b>N</b> for a new transaction, type the amount, pick the category, Enter.</>]} />
          <Card e="🖥️" t="Windows tray" sub="Right-click the Mony Note icon near the clock" steps={[<>Choose <b>Add expense</b> or <b>Add income</b>.</>, <>Or turn on the <b>Desktop widget</b> from the same menu.</>]} />
          <Card e="📋" t="Paste a bank message" sub="Ctrl + V anywhere in the app" steps={[<>Copy a bank SMS or e-mail and press <b>Ctrl + V</b> — it's detected automatically.</>]} />
        </>
      )}

      <button className="btn primary block mt" onClick={() => openTx({ type: 'expense' })}>
        Try it now: add an expense
      </button>
    </Screen>
  )
}
