import { motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { Logo } from '../components/Logo'
import { readStatement, type Statement } from '../lib/ledger'

/**
 * Read-only money history a friend shared over WhatsApp (mony-note.web.app/#st=…).
 * Written from the reader's side: "You owe Mubaris AED 200".
 * Everything comes from the link itself — nothing is loaded from a server.
 */
export function StatementView() {
  const [st, setSt] = useState<Statement | null | undefined>(undefined)
  useEffect(() => {
    readStatement(location.hash).then(setSt)
    document.title = 'Money history · Money Note'
  }, [])
  const money = (v: number, c = st?.c ?? '') => `${c} ${Math.abs(v).toLocaleString(undefined, { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })}`.trim()
  const day = (d: string) => new Date(d + 'T00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

  if (st === undefined) return <div className="stmt" />
  if (!st)
    return (
      <div className="stmt">
        <div className="stmt-card center">
          <Logo size={56} />
          <h2>This link doesn't work</h2>
          <p className="muted">It may be cut off. Ask your friend to send it again.</p>
        </div>
      </div>
    )

  // the sender's "they owe me" is the reader's "I owe them"
  const youOwe = st.b > 0
  const settled = st.b === 0
  return (
    <div className="stmt">
      <motion.div className="stmt-card" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}>
        <div className="stmt-head">
          <Logo size={34} />
          <div>
            <div className="stmt-small">Money history shared by</div>
            <b>{st.f}</b>
          </div>
        </div>

        <div className="stmt-bal" style={{ '--c': settled ? 'var(--green)' : youOwe ? 'var(--red)' : 'var(--green)' } as React.CSSProperties}>
          <div className="stmt-small">Hi {st.t} 👋</div>
          {st.bs && st.bs.length > 1 ? (
            // several currencies: each one apart
            st.bs.map(([c, b]) => (
              <div key={c} style={{ color: b > 0 ? 'var(--red)' : 'var(--green)' }}>
                <div className="stmt-what">{b > 0 ? `You owe ${st.f}` : `${st.f} owes you`}</div>
                <div className="stmt-amt">{money(b, c)}</div>
              </div>
            ))
          ) : (
            <>
              <div className="stmt-what">{settled ? 'You are all settled up' : youOwe ? `You owe ${st.f}` : `${st.f} owes you`}</div>
              {!settled && <div className="stmt-amt">{money(st.b)}</div>}
              {settled && <div className="stmt-amt">✓</div>}
            </>
          )}
        </div>

        <div className="stmt-list">
          {st.e.map(([d, k, a, note, due, cur], i) => {
            // 'g' = the sender gave → the reader received
            const got = k === 'g'
            return (
              <motion.div key={i} className="stmt-row" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + Math.min(i, 12) * 0.035 }}>
                <span className="stmt-ico" style={{ background: got ? 'var(--green)' : 'var(--red)' }}>{got ? '↓' : '↑'}</span>
                <div className="grow">
                  <div className="stmt-t">{got ? `${st.f} gave you` : `You gave ${st.f}`}</div>
                  <div className="stmt-small">
                    {day(d)}
                    {note ? ` · ${note}` : ''}
                    {due ? ` · due ${day(due)}` : ''}
                  </div>
                </div>
                <b className="num" style={{ color: got ? 'var(--green)' : 'var(--red)' }}>
                  {got ? '+' : '−'}
                  {money(a, cur || st.c)}
                </b>
              </motion.div>
            )
          })}
        </div>
        <div className="stmt-small center" style={{ marginTop: 14 }}>
          Sent {new Date(st.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} · this page only shows what is inside the link
        </div>
      </motion.div>
      <a className="stmt-cta" href="/">
        Track your own money for free with <b>Money Note</b> →
      </a>
    </div>
  )
}
