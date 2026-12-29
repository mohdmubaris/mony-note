import { useLiveQuery } from 'dexie-react-hooks'
import { motion } from 'framer-motion'
import { useEffect, useMemo, useState } from 'react'
import { AttachField } from '../components/AttachField'
import { Icon } from '../components/Icon'
import { Amount, confirmDialog, Empty, Reveal, Screen, Sheet } from '../components/ui'
import { db } from '../db'
import { fetchRemoteConfig, type InvestTip } from '../lib/cloud'
import { safeUrl } from '../lib/donate'
import { getCurrency, num } from '../lib/format'
import { allCurrencies, currencyLabel, POPULAR_CURRENCIES, toBaseSync } from '../lib/fx'
import { PieChart } from '../components/PieChart'
import { CalculatorCards } from '../components/Calculators'
import { useUI, type AppData } from '../store'
import type { Investment, InvestmentKind } from '../types'

export const INVEST_KINDS: Record<InvestmentKind, { label: string; emoji: string; color: string }> = {
  stocks: { label: 'Stocks', emoji: '📈', color: '#0A84FF' },
  funds: { label: 'Mutual funds / ETFs', emoji: '🧺', color: '#5E5CE6' },
  gold: { label: 'Gold & silver', emoji: '🪙', color: '#FFB800' },
  crypto: { label: 'Crypto', emoji: '₿', color: '#FF9F0A' },
  deposit: { label: 'Fixed deposit', emoji: '🏦', color: '#30D158' },
  property: { label: 'Property', emoji: '🏠', color: '#BF5AF2' },
  retirement: { label: 'Pension / retirement', emoji: '🧓', color: '#30B0C7' },
  other: { label: 'Other', emoji: '💼', color: '#8E8E93' },
}

export function InvestmentsScreen({ d: _d }: { d: AppData }) {
  void _d
  const list = useLiveQuery(() => db.investments.toArray(), []) ?? []
  const [edit, setEdit] = useState<Partial<Investment> | null>(null)
  const [tips, setTips] = useState<InvestTip[]>(() => JSON.parse(localStorage.getItem('invest-tips') ?? '[]'))
  useEffect(() => {
    fetchRemoteConfig().then((rc) => {
      const t = (rc?.invest ?? []).filter((x) => x && x.title)
      localStorage.setItem('invest-tips', JSON.stringify(t))
      setTips(t)
    })
  }, [])

  const base = getCurrency()
  // holdings can be in any currency; totals are in my main currency (saved exchange rates)
  const inBase = (v: number, c?: string) => toBaseSync(v, c, base)
  const tot = useMemo(() => {
    const invested = list.reduce((s, x) => s + inBase(x.invested, x.currency), 0)
    const value = list.reduce((s, x) => s + inBase(x.value, x.currency), 0)
    return { invested, value, gain: value - invested, pct: invested ? ((value - invested) / invested) * 100 : 0 }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, base])
  const byKind = useMemo(() => {
    const m = new Map<InvestmentKind, number>()
    for (const x of list) m.set(x.kind, (m.get(x.kind) ?? 0) + inBase(x.value, x.currency))
    return [...m.entries()].sort((a, b) => b[1] - a[1])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, base])
  const up = tot.gain >= 0

  return (
    <Screen title="Investments" back pushed right={<button className="icon-btn accent" aria-label="Add investment" onClick={() => setEdit({ kind: 'stocks' })}><Icon name="plus" /></button>}>
      {list.length === 0 ? (
        <Empty
          emoji="📈"
          title="Track what you invest"
          text="Stocks, funds, gold, crypto, deposits or property: add what you put in and what it's worth now. Private, on your device."
          action={
            <button className="btn primary" onClick={() => setEdit({ kind: 'stocks' })}>
              <Icon name="plus" /> Add investment
            </button>
          }
        />
      ) : (
        <>
          <Reveal>
            <div className="card glassy invest-hero">
              <div className="muted" style={{ fontWeight: 600, fontSize: 14 }}>
                Portfolio value
              </div>
              <div className="invest-total">
                <Amount value={tot.value} />
              </div>
              <div className="hstack" style={{ gap: 8, justifyContent: 'center' }}>
                <span className="invest-chip" style={{ '--c': up ? 'var(--green)' : 'var(--red)' } as React.CSSProperties}>
                  <Icon name={up ? 'arrowUp' : 'arrowDown'} size={14} stroke={2.6} /> <Amount value={Math.abs(tot.gain)} animated={false} /> · {up ? '+' : '−'}
                  {num(Math.abs(tot.pct), 1)}%
                </span>
                <span className="muted" style={{ fontSize: 13.5 }}>
                  invested <Amount value={tot.invested} animated={false} />
                </span>
              </div>
            </div>
          </Reveal>
          {tot.value > 0 && (
            <>
              <div className="section-title sm">Where it's invested</div>
              <div className="card">
                <PieChart
                  slices={byKind.map(([k, v]) => ({ key: k, label: INVEST_KINDS[k].label, value: v, color: INVEST_KINDS[k].color, emoji: INVEST_KINDS[k].emoji }))}
                  center={
                    <>
                      <span className="pie-sub">{list.length} holding{list.length === 1 ? '' : 's'}</span>
                      <b>
                        <Amount value={tot.value} animated={false} cur={false} />
                      </b>
                      <span className="pie-sub">{base}</span>
                    </>
                  }
                  money={(v) => <Amount value={v} animated={false} />}
                />
              </div>
            </>
          )}
          <div className="section-title sm">Holdings</div>
          <div className="list">
            {list.map((x) => {
              const g = x.value - x.invested
              const k = INVEST_KINDS[x.kind]
              return (
                <button key={x.id} className="row" onClick={() => setEdit(x)}>
                  <span className="ico-box" style={{ background: k.color, fontSize: 17 }}>
                    {k.emoji}
                  </span>
                  <div className="main">
                    <div className="title">{x.name}</div>
                    <div className="sub">
                      {k.label} · updated {new Date(x.updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontWeight: 700 }}>
                      <Amount value={x.value} animated={false} cur={!!x.currency && x.currency !== base} currency={x.currency} />
                    </div>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: g >= 0 ? 'var(--green)' : 'var(--red)' }}>
                      {g >= 0 ? '+' : '−'}
                      {num(Math.abs(g))}
                      {x.invested ? ` · ${num((g / x.invested) * 100, 1)}%` : ''}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </>
      )}

      <div className="section-title sm">Calculators</div>
      <CalculatorCards />

      <div className="section-title sm">Ideas & suggestions</div>
      {tips.length === 0 ? (
        <div className="card hstack" style={{ gap: 12 }}>
          <span style={{ fontSize: 26 }}>💡</span>
          <p className="muted" style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
            Investment ideas and partner offers will appear here soon.
          </p>
        </div>
      ) : (
        <div className="vstack">
          {tips.map((t, i) => {
            const url = t.url ? safeUrl(t.url) : null
            return (
              <motion.button key={i} whileTap={{ scale: 0.985 }} className="card invest-tip" disabled={!url} onClick={() => url && window.open(url, '_blank', 'noopener,noreferrer')}>
                <span className="e">{t.emoji || '💡'}</span>
                <span className="grow">
                  <b>{t.title}</b>
                  {t.text && <span className="muted">{t.text}</span>}
                </span>
                {t.sponsored && <span className="tag">Sponsored</span>}
                {url && <Icon name="chev" size={18} style={{ color: 'var(--text-3)' }} />}
              </motion.button>
            )
          })}
        </div>
      )}
      <p className="note">Money Note doesn't give financial advice. Values are what you enter; update them whenever you like. Sponsored items are marked.</p>
      <InvestSheet value={edit} onClose={() => setEdit(null)} />
    </Screen>
  )
}

/** main currency first, then the popular ones */
export function CurrencyPick({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  const base = getCurrency()
  const list = [...new Set([base, ...POPULAR_CURRENCIES, value].filter(Boolean))]
  return (
    <div className="cur-pick">
      {list.map((c) => (
        <button key={c} type="button" className={`chip${value === c ? ' on' : ''}`} onClick={() => onChange(c)}>
          {c}
        </button>
      ))}
      {/* every other currency in the world */}
      <select className="input cur-more" value="" onChange={(e) => e.target.value && onChange(e.target.value)} aria-label="Other currency">
        <option value="">Other currency…</option>
        {allCurrencies()
          .filter((c) => !list.includes(c))
          .map((c) => (
            <option key={c} value={c}>
              {currencyLabel(c)}
            </option>
          ))}
      </select>
    </div>
  )
}

function InvestSheet({ value, onClose }: { value: Partial<Investment> | null; onClose: () => void }) {
  const { toast } = useUI()
  const [x, setX] = useState<Partial<Investment>>({})
  const [key, setKey] = useState<unknown>(null)
  if (value !== key) {
    setKey(value)
    setX(value ?? {})
  }
  const save = async () => {
    const invested = Number(x.invested) || 0
    const val = x.value == null || String(x.value) === '' ? invested : Number(x.value) || 0
    if (!x.name?.trim()) return toast('Give it a name', '✏️')
    const cur = x.currency && x.currency !== getCurrency() ? x.currency : undefined
    const row = { name: x.name.trim().slice(0, 60), kind: x.kind ?? 'other', invested, value: val, currency: cur, note: x.note?.trim() || undefined, photo: x.photo, updatedAt: Date.now() }
    if (x.id) await db.investments.update(x.id, row)
    else await db.investments.add({ ...row, createdAt: Date.now() })
    onClose()
  }
  return (
    <Sheet open={!!value} onClose={onClose} title={x.id ? 'Edit investment' : 'New investment'}>
      <div className="invest-kinds">
        {(Object.keys(INVEST_KINDS) as InvestmentKind[]).map((k) => (
          <button key={k} className={`chip${x.kind === k ? ' on' : ''}`} style={{ '--c': INVEST_KINDS[k].color } as React.CSSProperties} onClick={() => setX((p) => ({ ...p, kind: k }))}>
            <span>{INVEST_KINDS[k].emoji}</span> {INVEST_KINDS[k].label}
          </button>
        ))}
      </div>
      <div className="field mt">
        <label>Name</label>
        <input className="input" placeholder="e.g. Apple shares, Gold coins, FD at ADCB" value={x.name ?? ''} onChange={(e) => setX((p) => ({ ...p, name: e.target.value }))} />
      </div>
      <div className="field">
        <label>Currency</label>
        <CurrencyPick value={x.currency ?? getCurrency()} onChange={(c) => setX((p) => ({ ...p, currency: c }))} />
      </div>
      <div className="grid-2">
        <div className="field">
          <label>I invested</label>
          <input className="input num" inputMode="decimal" placeholder="0" value={x.invested ?? ''} onChange={(e) => setX((p) => ({ ...p, invested: e.target.value.replace(/[^0-9.]/g, '') as never }))} />
        </div>
        <div className="field">
          <label>Worth now</label>
          <input className="input num" inputMode="decimal" placeholder="same" value={x.value ?? ''} onChange={(e) => setX((p) => ({ ...p, value: e.target.value.replace(/[^0-9.]/g, '') as never }))} />
        </div>
      </div>
      <div className="field">
        <label>Note (optional)</label>
        <input className="input" placeholder="Broker, account, maturity date…" value={x.note ?? ''} onChange={(e) => setX((p) => ({ ...p, note: e.target.value }))} />
      </div>
      <AttachField value={x.photo} onChange={(photo) => setX((p) => ({ ...p, photo }))} />
      <button className="btn primary block" onClick={save}>
        <Icon name="check" /> Save
      </button>
      {x.id && (
        <button
          className="btn danger block mt"
          onClick={async () => {
            if (!(await confirmDialog({ title: `Delete ${x.name}?`, ok: 'Delete', danger: true }))) return
            await db.investments.delete(x.id!)
            onClose()
          }}
        >
          <Icon name="trash" size={18} /> Delete
        </button>
      )}
    </Sheet>
  )
}
