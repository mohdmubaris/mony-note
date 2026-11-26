import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useMemo, useState } from 'react'
import { Icon } from '../components/Icon'
import { TxRow } from '../components/shared'
import { Amount, Empty, Reveal, Row, Screen, Segmented } from '../components/ui'
import { db } from '../db'
import { captureKey, ingest, saveFromInbox } from '../lib/capture'
import { siteUrl } from '../lib/ledger'
import { totals } from '../lib/finance'
import { getCurrency, monthLabel, money, TYPE_META } from '../lib/format'
import { detectSubscriptions, SAFE_LEVELS, safeToSpend } from '../lib/insights'
import { SafeSetupSheet } from '../components/SafeSetup'
import { AndroidCaptureSteps, PopupPreview } from '../components/CaptureTutorial'
import { canNativeCapture } from '../lib/nativeCapture'
import { merchantKey } from '../lib/parser'
import { myDueDebts } from '../lib/ledger'
import { useUI, type AppData } from '../store'
import type { InboxItem, TxType } from '../types'

// ───────────────────────── Inbox ─────────────────────────
export function Inbox({ d }: { d: AppData }) {
  const { push, toast } = useUI()
  const [text, setText] = useState('')
  const detect = async (t: string, src: InboxItem['source'] = 'paste') => {
    const r = await ingest(t, src)
    if (r.status === 'ignored') toast('No amount found in that message', '🤔')
    else if (r.status === 'saved') toast('Recorded automatically', '⚡')
    else toast('Added to inbox', '📥')
    setText('')
  }
  return (
    <Screen
      title="Capture Inbox"
      back
      pushed
      right={
        <motion.button whileTap={{ scale: 0.88 }} className="icon-btn" onClick={() => push('capture-setup')} aria-label="Setup">
          <Icon name="gear" />
        </motion.button>
      }
    >
      <div className="card mb">
        <div style={{ fontWeight: 650, marginBottom: 8 }}>Paste a bank SMS or email</div>
        <textarea className="input" rows={3} placeholder={`e.g. Purchase of ${getCurrency()} 45.50 with Card ending 1234 at CARREFOUR. Avl Bal ${getCurrency()} 2,310.20`} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="grid-2 mt">
          <button
            className="btn sm"
            onClick={async () => {
              try {
                const t = await navigator.clipboard.readText()
                if (t) detect(t)
                else toast('Clipboard is empty', '📋')
              } catch {
                toast('Allow clipboard access, or paste into the box', '📋')
              }
            }}
          >
            <Icon name="clipboard" size={18} /> From clipboard
          </button>
          <button className="btn primary sm" disabled={!text.trim()} onClick={() => detect(text)}>
            <Icon name="sparkle" size={18} /> Detect
          </button>
        </div>
      </div>

      {d.inbox.length === 0 ? (
        <Empty emoji="📭" title="All caught up" text="New bank messages will appear here, ready for one-tap categorizing." action={<button className="btn" onClick={() => push('capture-setup')}>Set up automatic capture</button>} />
      ) : (
        <div className="vstack">
          <AnimatePresence initial={false}>
            {d.inbox.map((it) => (
              <InboxCard key={it.id} it={it} d={d} />
            ))}
          </AnimatePresence>
        </div>
      )}
    </Screen>
  )
}

function InboxCard({ it, d }: { it: InboxItem; d: AppData }) {
  const { celebrate, openTx } = useUI()
  const [type, setType] = useState<TxType>(it.parsed.type ?? 'expense')
  const [showRaw, setShowRaw] = useState(false)
  const kind = type === 'income' || type === 'deposit' ? 'income' : 'expense'
  const suggestion = useMemo(() => {
    const key = merchantKey(it.parsed.merchant)
    if (!key) return undefined
    // most used category for this merchant
    const counts = new Map<number, number>()
    for (const x of d.txs) if (x.categoryId != null && merchantKey(x.merchant || x.note) === key) counts.set(x.categoryId, (counts.get(x.categoryId) ?? 0) + 1)
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  }, [it, d.txs])
  const cats = d.categories.filter((c) => c.kind === kind && !c.archived)
  const ordered = suggestion != null ? [...cats.filter((c) => c.id === suggestion), ...cats.filter((c) => c.id !== suggestion)] : cats
  const meta = TYPE_META[type]
  const amount = it.parsed.amount ?? 0

  const pick = async (categoryId?: number) => {
    await saveFromInbox(it.id!, { categoryId, type })
    celebrate(type, amount)
  }
  return (
    <motion.div layout className="card" initial={{ opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: 80, height: 0, padding: 0, margin: 0 }} transition={{ duration: 0.35 }}>
      <div className="hstack" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <div style={{ fontSize: 28, fontWeight: 800, color: meta.color }}>
            {meta.sign > 0 ? '+' : meta.sign < 0 ? '−' : ''}
            <Amount value={amount} currency={it.parsed.currency} animated={false} />
          </div>
          <div className="muted" style={{ fontSize: 14 }}>
            {it.parsed.merchant ?? 'Unknown merchant'}
            {it.parsed.mask ? ` · ••${it.parsed.mask}` : ''} · {new Date(it.receivedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
          </div>
        </div>
        <span className="tag" style={{ '--c': 'var(--accent)' } as React.CSSProperties}>
          {it.source}
        </span>
      </div>
      <div className="chips" style={{ margin: '12px 0 4px' }}>
        {(['expense', 'income', 'withdrawal', 'deposit'] as TxType[]).map((t) => (
          <button key={t} className={`chip${t === type ? ' on' : ''}`} style={{ '--c': TYPE_META[t].color, height: 32, fontSize: 13 } as React.CSSProperties} onClick={() => setType(t)}>
            {TYPE_META[t].label}
          </button>
        ))}
      </div>
      <div className="muted" style={{ fontSize: 13, fontWeight: 600, margin: '10px 2px 8px' }}>
        What was it for?
      </div>
      <div className="chips">
        {ordered.slice(0, 12).map((c) => (
          <motion.button
            key={c.id}
            whileTap={{ scale: 0.9 }}
            className={`chip${c.id === suggestion ? ' on' : ''}`}
            style={{ '--c': c.color } as React.CSSProperties}
            onClick={() => pick(c.id)}
          >
            {c.emoji} {c.name}
            {c.id === suggestion && ' ✨'}
          </motion.button>
        ))}
      </div>
      <div className="hstack mt" style={{ gap: 8 }}>
        <button className="btn sm" onClick={() => openTx({ inboxId: it.id, type, amount, note: it.parsed.merchant, merchant: it.parsed.merchant, date: new Date(it.receivedAt - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16), source: it.source === 'paste' ? 'share' : it.source })}>
          <Icon name="edit" size={16} /> Details
        </button>
        <button className="btn sm" onClick={() => setShowRaw((s) => !s)}>
          <Icon name="message" size={16} /> Message
        </button>
        <div className="grow" />
        <button className="btn sm danger" onClick={() => db.inbox.update(it.id!, { status: 'dismissed' })}>
          Ignore
        </button>
      </div>
      <AnimatePresence>
        {showRaw && (
          <motion.pre
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: 13, color: 'var(--text-2)', background: 'var(--card-2)', borderRadius: 12, padding: 12, margin: '12px 0 0', overflow: 'hidden' }}
          >
            {it.raw}
          </motion.pre>
        )}
      </AnimatePresence>
    </motion.div>
  )
}

// ───────────────────────── iPhone: let Siri build the automation ─────────────────────────
/** Newer iOS can build a shortcut from a sentence (Shortcuts → + → "Describe a shortcut"). These prompts are written so it gets it right first time. */
function SiriPrompts({ d, url }: { d: AppData; url: string }) {
  const { toast } = useUI()
  const [open, setOpen] = useState<string | null>('sms')
  // your most-used expense categories first, then the rest (max 8 keeps the menu short)
  const cats = useMemo(() => {
    const uses = new Map<number, number>()
    for (const t of d.txs) if (t.type === 'expense' && t.categoryId != null) uses.set(t.categoryId, (uses.get(t.categoryId) ?? 0) + 1)
    return d.categories
      .filter((c) => c.kind === 'expense' && !c.archived)
      .sort((a, b) => (uses.get(b.id!) ?? 0) - (uses.get(a.id!) ?? 0) || a.order - b.order)
      .slice(0, 7)
      .map((c) => c.name)
      .concat('Other')
  }, [d.txs, d.categories])
  const cur = getCurrency()
  const list = cats.map((c) => `"${c}"`).join(', ')
  const link = url.replace(/cat=&capture=$/, '')
  const prompts = [
    {
      key: 'sms',
      e: '💬',
      t: 'Bank SMS',
      text: `Create a personal automation that runs when I receive a message that contains "${cur}" or "debited" or "spent" or "purchase" or "credited". Run it immediately without asking and without notifying me. Then show a "Choose from Menu" with the prompt "What was it for?" and these options: ${list}. For whichever option I choose, open this URL: ${link}cat=[the option I chose]&capture=[the full text of the message that triggered the automation, URL-encoded]. Use the exact URL — do not change it.`,
    },
    {
      key: 'pay',
      e: '💳',
      t: 'Apple Pay & Wallet',
      text: `Create a personal automation that runs when I tap to pay with any of my Wallet cards (Transaction trigger). Run it immediately without asking. Show a "Choose from Menu" with the prompt "What was it for?" and these options: ${list}. For whichever option I choose, open this URL: ${link.replace('source=sms', 'source=notification')}cat=[the option I chose]&capture=Paid [Amount] at [Merchant] (insert the transaction's Amount and Merchant, URL-encoded). Use the exact URL — do not change it.`,
    },
    {
      key: 'mail',
      e: '✉️',
      t: 'Bank email',
      text: `Create a personal automation that runs when I get an email whose subject contains "transaction" or "debited" or "purchase" or "payment". Run it immediately without asking. Show a "Choose from Menu" with the prompt "What was it for?" and these options: ${list}. For whichever option I choose, open this URL: ${link.replace('source=sms', 'source=email')}cat=[the option I chose]&capture=[the subject and body of the email, URL-encoded]. Use the exact URL — do not change it.`,
    },
  ]
  return (
    <div className="siri-card">
      <div className="hstack" style={{ gap: 10, alignItems: 'flex-start' }}>
        <span style={{ fontSize: 28 }}>✨</span>
        <div>
          <b>Easiest: let Siri build it for you</b>
          <div className="muted" style={{ fontSize: 13.5, lineHeight: 1.5, marginTop: 2 }}>
            On newer iOS, Shortcuts can create the automation from a sentence. Copy a prompt below, then open <b>Shortcuts</b> → <b>+</b> → paste it into <b>“Describe a shortcut”</b>. Check it, tap <b>Done</b>.
          </div>
        </div>
      </div>
      {prompts.map((p) => (
        <div key={p.key} className={`siri-prompt${open === p.key ? ' on' : ''}`}>
          <button className="siri-head" onClick={() => setOpen(open === p.key ? null : p.key)}>
            <span>{p.e}</span>
            <b className="grow">{p.t}</b>
            <span className="muted">{open === p.key ? '−' : '+'}</span>
          </button>
          <AnimatePresence initial={false}>
            {open === p.key && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: 'hidden' }}>
                <p className="siri-text">{p.text}</p>
                <button
                  className="btn primary block"
                  onClick={async () => {
                    await navigator.clipboard.writeText(p.text)
                    toast('Prompt copied — paste it in Shortcuts → “Describe a shortcut”', '✨')
                  }}
                >
                  <Icon name="clipboard" size={18} /> Copy prompt
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      ))}
      <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5, marginTop: 8 }}>
        💡 The prompt has your private capture link inside — don't share it. If Siri asks a question, answer it; if something looks different, use the steps below. Test it: send yourself a message with “{cur} 10 debited”.
      </div>
    </div>
  )
}

// ───────────────────────── Capture setup guide ─────────────────────────
export function CaptureSetup({ d }: { d: AppData }) {
  const [p, setP] = useState<'android' | 'iphone' | 'email' | 'desktop'>(/iphone|ipad/i.test(navigator.userAgent) ? 'iphone' : /android/i.test(navigator.userAgent) ? 'android' : 'desktop')
  const { toast } = useUI()
  const [key, setKey] = useState('')
  useEffect(() => void captureKey().then(setKey), [])
  const url = `${siteUrl()}/?source=sms&k=${key}&cat=&capture=`
  const Step = ({ n, children }: { n: number; children: React.ReactNode }) => (
    <div className="hstack" style={{ alignItems: 'flex-start', gap: 14, padding: '10px 0' }}>
      <span style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--accent)', color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 700, flexShrink: 0, fontSize: 14 }}>{n}</span>
      <div style={{ lineHeight: 1.5, paddingTop: 2 }}>{children}</div>
    </div>
  )
  return (
    <Screen title="Automatic capture" back pushed>
      <div className="mb">
        <Segmented
          value={p}
          onChange={setP}
          options={[
            { value: 'android', label: 'Android' },
            { value: 'iphone', label: 'iPhone' },
            { value: 'email', label: 'Email' },
            { value: 'desktop', label: 'Desktop' },
          ]}
        />
      </div>
      <motion.div key={p} className="card" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        {p === 'android' && (
          <>
            <div style={{ fontWeight: 700, fontSize: 18, marginBottom: 6 }}>📱 Android — automatic, even when the app is closed</div>
            <p className="muted" style={{ marginTop: 0, lineHeight: 1.5 }}>
              Bank SMS, email alerts and bank / payment-app notifications pop up with category buttons. One tap and the payment is added.
            </p>
            <PopupPreview d={d} />
            {canNativeCapture() ? (
              <AndroidCaptureSteps d={d} />
            ) : (
              <>
                <Step n={1}>Install the Mony Note Android app (More → Get the app).</Step>
                <Step n={2}>
                  Open it and follow the 30-second set-up: allow <b>notifications</b> and <b>notification access</b>.
                </Step>
                <Step n={3}>Each payment now asks: “{getCurrency()} 45 at Carrefour — what was it for?” Tap a category and it is added.</Step>
                <div className="hstack" style={{ marginTop: 8, padding: 12, borderRadius: 12, background: 'var(--card-2)', fontSize: 14, gap: 10 }}>
                  💡 On this website: copy a bank message and paste it in the Capture Inbox.
                </div>
              </>
            )}
          </>
        )}
        {p === 'iphone' && (
          <>
            <div style={{ fontWeight: 700, fontSize: 18, marginBottom: 6 }}>🍎 iPhone — Shortcuts automation</div>
            <p className="muted" style={{ marginTop: 0, lineHeight: 1.5 }}>
              Apple doesn't let any app read your messages, but the built-in Shortcuts app can ask you “what was it for?” with buttons the moment a bank SMS or email arrives.
            </p>
            <SiriPrompts d={d} url={url} />
            <div className="section-title sm" style={{ marginTop: 18 }}>
              Or build it yourself
            </div>
            <Step n={1}>
              Open <b>Shortcuts</b> → <b>Automation</b> → <b>+</b> → <b>Message</b> (or <b>Email</b> for bank emails).
            </Step>
            <Step n={2}>
              <b>Message Contains</b>: a word your bank uses, e.g. <code>{getCurrency()}</code> or <code>debited</code>. Choose <b>Run Immediately</b>.
            </Step>
            <Step n={3}>
              Add <b>Choose from Menu</b>, prompt <i>What was it for?</i>, with your categories: {d.categories.filter((c) => c.kind === 'expense' && !c.archived).slice(0, 4).map((c) => c.name).join(', ')}…
            </Step>
            <Step n={4}>
              Under each choice add <b>Open URLs</b> with this link, then type the category name after <code>cat=</code> and insert <b>Shortcut Input → Content</b> at the very end:
            </Step>
            <button
              className="chip"
              style={{ width: '100%', justifyContent: 'space-between', height: 'auto', padding: 12, whiteSpace: 'normal', wordBreak: 'break-all', textAlign: 'left' }}
              onClick={async () => {
                await navigator.clipboard.writeText(url)
                toast('URL copied', '📋')
              }}
            >
              <code style={{ fontSize: 13 }}>{url}</code>
              <Icon name="clipboard" size={18} />
            </button>
            <Step n={5}>Done: a banner asks what each payment was for; tap a category and it is added (and synced to your other devices when you are signed in).</Step>
            <div className="ct-step col" style={{ marginTop: 10 }}>
              <div className="ct-t">💳 Apple Pay & Wallet payments</div>
              <div className="ct-s" style={{ lineHeight: 1.55 }}>
                In Shortcuts → <b>Automation</b> → <b>+</b> → <b>Transaction</b>, pick your cards and choose <b>Run Immediately</b>. Add the same <b>Choose from Menu</b>, and in <b>Open URLs</b> end the link with:
                <code style={{ display: 'block', marginTop: 6, wordBreak: 'break-all' }}>Paid [Amount] at [Merchant]</code>
                (insert the <b>Amount</b> and <b>Merchant</b> variables). Every tap-to-pay then asks what it was for.
              </div>
            </div>
          </>
        )}
        {p === 'email' && (
          <>
            <div style={{ fontWeight: 700, fontSize: 18, marginBottom: 6 }}>✉️ Bank email alerts</div>
            <Step n={1}>
              <b>Android app:</b> email alerts from Gmail, Outlook and other mail apps pop up automatically (turn on “Email alerts” in the Android set-up).
            </Step>
            <Step n={2}>
              <b>iPhone:</b> use the iPhone tab, but pick the <b>Email</b> automation and your bank's sender address.
            </Step>
            <Step n={3}>
              <b>Anywhere else:</b> copy the email text and paste it in the Capture Inbox (or press Ctrl + V in the app). Amount, shop and card are detected automatically.
            </Step>
          </>
        )}
        {p === 'desktop' && (
          <>
            <div style={{ fontWeight: 700, fontSize: 18, marginBottom: 6 }}>💻 Desktop</div>
            <Step n={1}>Copy any bank message or email.</Step>
            <Step n={2}>
              Press <b>Ctrl + V</b> anywhere in Mony Note — it's detected instantly.
            </Step>
            <Step n={3}>Drag a receipt photo or PDF onto the window to scan it.</Step>
          </>
        )}
      </motion.div>
    </Screen>
  )
}

// ───────────────────────── Subscriptions ─────────────────────────
export function Subscriptions({ d }: { d: AppData }) {
  const { toast } = useUI()
  const subs = useMemo(() => detectSubscriptions(d.txs), [d.txs])
  const monthly = subs.reduce((s, x) => s + x.yearly / 12, 0)
  return (
    <Screen title="Subscriptions" back pushed>
      <div className="card glassy mb">
        <div className="muted">Recurring charges cost you</div>
        <div style={{ fontSize: 30, fontWeight: 800 }}>
          <Amount value={monthly} /> <span className="muted" style={{ fontSize: 16, fontWeight: 500 }}>/ month</span>
        </div>
        <div className="muted" style={{ fontSize: 14 }}>
          That's <Amount value={monthly * 12} animated={false} /> every year.
        </div>
      </div>
      {subs.length === 0 ? (
        <Empty emoji="🕵️" title="No leaks found (yet)" text="When the same charge repeats weekly, monthly or yearly, it's flagged here — and you're alerted 24 hours before it renews." />
      ) : (
        <div className="list">
          {subs.map((s, i) => {
            const c = s.categoryId != null ? d.catMap.get(s.categoryId) : undefined
            const soon = s.dueInHours <= 48
            const planned = d.planned.some((p) => Math.abs(p.amount - s.amount) < 0.5 && (p.note ?? '').toLowerCase() === s.name.toLowerCase())
            return (
              <motion.div key={s.key} className="row" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }}>
                <span className="ico">{c?.emoji ?? '🔁'}</span>
                <div className="main">
                  <div className="title">{s.name}</div>
                  <div className="sub" style={{ color: soon ? 'var(--orange)' : undefined }}>
                    Every {s.every} · next {new Date(s.next + 'T00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} {soon && '⏰'} · paid {s.count}×
                  </div>
                </div>
                <div className="end" style={{ flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                  <Amount value={s.amount} animated={false} />
                  {!planned && (
                    <button
                      className="tag"
                      onClick={async () => {
                        await db.planned.add({ type: 'expense', amount: s.amount, categoryId: s.categoryId, accountId: s.accountId, note: s.name, every: s.every, next: s.next, auto: false, active: true })
                        toast('Added to Planned', '🗓️')
                      }}
                    >
                      + plan
                    </button>
                  )}
                </div>
              </motion.div>
            )
          })}
        </div>
      )}
      <p className="note">Detected from your history: same merchant, similar amount, regular rhythm. Cancel the ones you don't use — that's free money.</p>
    </Screen>
  )
}

// ───────────────────────── Safe-to-spend detail ─────────────────────────
export function SafeDetail({ d }: { d: AppData }) {
  const subs = useMemo(() => detectSubscriptions(d.txs), [d.txs])
  const s = useMemo(() => safeToSpend(d.accounts, d.txs, d.planned, d.goals, subs, myDueDebts(d.people, d.debts), d.settings.safePlan as never), [d, subs])
  const color = s.status === 'good' ? 'var(--green)' : s.status === 'tight' ? 'var(--orange)' : 'var(--red)'
  const [setup, setSetup] = useState(false)
  const level = SAFE_LEVELS.find((l) => l.id === s.plan.level) ?? SAFE_LEVELS[1]
  const line =(label: string, v: number, sign: string, c?: string) => (
    <div className="hstack" style={{ justifyContent: 'space-between', padding: '12px 0', borderBottom: '1px solid var(--sep)' }}>
      <span>{label}</span>
      <b style={{ color: c }}>
        {sign}
        <Amount value={v} animated={false} />
      </b>
    </div>
  )
  return (
    <Screen title="Safe to Spend" back pushed>
      <div className="card glassy center mb" style={{ padding: 28 }}>
        <div className="muted">You can spend today</div>
        <div style={{ fontSize: 44, fontWeight: 800, color, letterSpacing: '-0.03em' }}>
          <Amount value={Math.max(0, s.leftToday)} />
        </div>
        <div className="muted">
          Daily allowance <Amount value={s.perDay} animated={false} /> · spent today <Amount value={s.spentToday} animated={false} />
        </div>
      </div>
      <button className="card hstack mb" onClick={() => setSetup(true)} style={{ width: '100%', textAlign: 'left', gap: 12 }}>
        <span style={{ fontSize: 26 }}>{level.emoji}</span>
        <span className="grow">
          <b>
            {s.plan.mode === 'auto' ? 'Automatic' : s.plan.mode === 'monthly' ? <>This month: <Amount value={s.plan.amount ?? 0} animated={false} /></> : <>Per day: <Amount value={s.plan.amount ?? 0} animated={false} /></>}
          </b>
          <div className="muted" style={{ fontSize: 14 }}>
            Level: {level.label} · {level.hint}
          </div>
        </span>
        <span className="link" style={{ color: 'var(--accent)', fontWeight: 600 }}>
          Change
        </span>
      </button>
      <div className="card">
        <div style={{ fontWeight: 700, marginBottom: 4 }}>How it's calculated</div>
        {s.plan.mode === 'auto' ? (
          <>
            {line('Money in spendable accounts', s.spendable, '')}
            {line('Upcoming bills this month', s.upcomingBills, '− ', 'var(--red)')}
            {line('Reserved for saving goals', s.goalReserve, '− ', 'var(--purple)')}
            {line('Free for the rest of the month', s.safeThisMonth, '= ', s.safeThisMonth < 0 ? 'var(--red)' : 'var(--green)')}
          </>
        ) : s.plan.mode === 'monthly' ? (
          <>
            {line('Spending money this month', (s.plan.amount ?? 0) * level.factor, '')}
            {line('Spent so far this month', s.spentThisMonth, '− ', 'var(--red)')}
            {line('Left for the rest of the month', s.safeThisMonth, '= ', s.safeThisMonth < 0 ? 'var(--red)' : 'var(--green)')}
          </>
        ) : (
          <>
            {line('Daily allowance', s.perDay, '')}
            {line('Spent today', s.spentToday, '− ', 'var(--red)')}
          </>
        )}
        <div className="muted" style={{ fontSize: 14, paddingTop: 12 }}>
          {s.plan.mode === 'daily'
            ? 'A fixed amount every day. The level adjusts it up or down.'
            : `÷ ${s.daysLeft} days left = your daily allowance. Spend less today and tomorrow's number grows.`}
        </div>
      </div>
      <SafeSetupSheet open={setup} onClose={() => setSetup(false)} plan={s.plan} />
      {s.bills.length > 0 && (
        <>
          <div className="section-title sm">Upcoming bills</div>
          <div className="list">
            {s.bills.map((b, i) => (
              <Row key={i} emoji="🧾" title={b.name} sub={new Date(b.date + 'T00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })} end={<Amount value={b.amount} animated={false} />} />
            ))}
          </div>
        </>
      )}
      <p className="note">Savings accounts and accounts marked “not in safe-to-spend” are excluded. Add rent and bills in Planned Tracking so they're reserved automatically.</p>
    </Screen>
  )
}

// ───────────────────────── Month balance ─────────────────────────
export function MonthBalance({ d }: { d: AppData }) {
  const { accountId } = useUI()
  const accId = accountId === 'all' ? undefined : accountId
  const [offset, setOffset] = useState(0)
  const [open, setOpen] = useState<TxType | null>(null)
  const ref = new Date()
  ref.setDate(1)
  ref.setMonth(ref.getMonth() + offset)
  const key = `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, '0')}`
  const list = d.txs.filter((x) => x.date.startsWith(key) && (accId == null || x.accountId === accId || x.toAccountId === accId))
  const t = totals(list, accId)
  const rows: { type: TxType; v: number }[] = [
    { type: 'income', v: t.income },
    { type: 'expense', v: t.expense },
    { type: 'deposit', v: t.deposit },
    { type: 'withdrawal', v: t.withdrawal },
    { type: 'saving', v: t.saving },
  ]
  return (
    <Screen title="Month Balance" back pushed>
      <div className="hstack" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
        <motion.button whileTap={{ scale: 0.88 }} className="icon-btn" onClick={() => setOffset((o) => o - 1)} aria-label="Previous month">
          <Icon name="back" />
        </motion.button>
        <div className="center">
          <div className="muted">{monthLabel(ref)}</div>
          <motion.div key={key} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} style={{ fontSize: 30, fontWeight: 800, color: t.balance < 0 ? 'var(--red)' : 'var(--text)' }}>
            <Amount value={t.balance} />
          </motion.div>
        </div>
        <motion.button whileTap={{ scale: 0.88 }} className="icon-btn" onClick={() => setOffset((o) => Math.min(0, o + 1))} disabled={offset >= 0} style={{ opacity: offset >= 0 ? 0.3 : 1 }} aria-label="Next month">
          <Icon name="chev" />
        </motion.button>
      </div>
      <div className="vstack">
        {rows.map((r, i) => (
          <Reveal key={r.type} delay={i * 0.04}>
            <div className="card glassy flush">
              <button className="row" style={{ minHeight: 64 }} onClick={() => setOpen(open === r.type ? null : r.type)}>
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: TYPE_META[r.type].color }} />
                <div className="main">
                  <div className="title" style={{ fontWeight: 600 }}>
                    {TYPE_META[r.type].label}
                  </div>
                </div>
                <div className="end">
                  <Amount value={r.v} />
                  <motion.span animate={{ rotate: open === r.type ? 90 : 0 }}>
                    <Icon name="chev" className="chev" />
                  </motion.span>
                </div>
              </button>
              <AnimatePresence>
                {open === r.type && (
                  <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} style={{ overflow: 'hidden', borderTop: '1px solid var(--sep)' }}>
                    {list.filter((x) => x.type === r.type).map((x) => <TxRow key={x.id} x={x} d={d} accountId={accId} />)}
                    {!list.some((x) => x.type === r.type) && <div className="muted center" style={{ padding: 16 }}>Nothing this month</div>}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </Reveal>
        ))}
      </div>
    </Screen>
  )
}

// ───────────────────────── Attached photos ─────────────────────────
export function Photos({ d }: { d: AppData }) {
  const { openTx } = useUI()
  const list = d.txs.filter((x) => x.photo)
  return (
    <Screen title="Attached Photos" back pushed>
      {list.length === 0 ? (
        <Empty emoji="🧾" title="No photos yet" text="Attach a receipt photo or scan one when adding a transaction." />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 10 }}>
          {list.map((x, i) => (
            <motion.button key={x.id} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: Math.min(i, 12) * 0.03 }} whileHover={{ scale: 1.03 }} onClick={() => openTx({ ...x })} style={{ position: 'relative', borderRadius: 16, overflow: 'hidden', aspectRatio: '3/4' }}>
              <img src={x.photo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              <span className="glass amt num" style={{ position: 'absolute', left: 6, bottom: 6, right: 6, borderRadius: 10, padding: '4px 8px', fontSize: 13, fontWeight: 700, boxShadow: 'none' }}>
                {money(x.amount)}
              </span>
            </motion.button>
          ))}
        </div>
      )}
    </Screen>
  )
}
