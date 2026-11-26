import { AnimatePresence, animate, motion } from 'framer-motion'
import { useEffect, useMemo, useState } from 'react'
import { emi, lumpsum, prepay, sip, sipForGoal } from '../lib/calc'
import { getCurrency, num } from '../lib/format'
import { PieChart } from './PieChart'
import { Segmented, Sheet } from './ui'

/** smoothly counts to the new value whenever inputs change */
function Big({ v }: { v: number }) {
  const [x, setX] = useState(v)
  useEffect(() => {
    const c = animate(x, v, { duration: 0.5, ease: [0.22, 1, 0.36, 1], onUpdate: setX })
    return () => c.stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v])
  return (
    <>
      {getCurrency()} {num(Math.round(x))}
    </>
  )
}

/** number field + slider, kept in sync */
function Slide({ label, value, onChange, min, max, step, suffix }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step: number; suffix?: string }) {
  return (
    <div className="calc-field">
      <div className="calc-label">
        <span>{label}</span>
        <span className="calc-input">
          <input inputMode="decimal" value={Number.isFinite(value) ? String(value) : ''} onChange={(e) => onChange(Number(e.target.value.replace(/[^0-9.]/g, '')) || 0)} />
          {suffix && <small>{suffix}</small>}
        </span>
      </div>
      <input type="range" className="calc-range" min={min} max={max} step={step} value={Math.min(max, Math.max(min, value))} onChange={(e) => onChange(Number(e.target.value))} style={{ '--p': `${((Math.min(max, value) - min) / (max - min)) * 100}%` } as React.CSSProperties} />
    </div>
  )
}

const money = (v: number) => `${getCurrency()} ${num(Math.round(v))}`

// ───────── EMI ─────────
export function EmiCalculator({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [amount, setAmount] = useState(500000)
  const [rate, setRate] = useState(9)
  const [tenure, setTenure] = useState(5)
  const [unit, setUnit] = useState<'years' | 'months'>('years')
  const months = Math.max(1, Math.round(unit === 'years' ? tenure * 12 : tenure))
  const r = useMemo(() => emi(amount, rate, months), [amount, rate, months])
  const extra = Math.round(r.emi * 0.1)
  const pp = useMemo(() => prepay(amount, rate, months, extra), [amount, rate, months, extra])
  const [showYears, setShowYears] = useState(false)
  return (
    <Sheet open={open} onClose={onClose} title="EMI calculator" full>
      <div className="calc-hero">
        <span className="muted">Monthly EMI</span>
        <b>
          <Big v={r.emi} />
        </b>
        <span className="muted">
          for {months} months · total {money(r.total)}
        </span>
      </div>
      <Slide label="Loan amount" value={amount} onChange={setAmount} min={10000} max={10000000} step={10000} suffix={getCurrency()} />
      <Slide label="Interest rate (per year)" value={rate} onChange={setRate} min={0} max={30} step={0.1} suffix="%" />
      <Slide label={`Tenure (${unit})`} value={tenure} onChange={setTenure} min={1} max={unit === 'years' ? 30 : 360} step={1} />
      <Segmented
        value={unit}
        onChange={(u) => {
          setTenure(u === 'months' ? Math.round(tenure * 12) : Math.max(1, Math.round(tenure / 12)))
          setUnit(u)
        }}
        options={[
          { value: 'years', label: 'Years' },
          { value: 'months', label: 'Months' },
        ]}
      />
      {r.emi > 0 && (
        <>
          <div className="card mt">
            <PieChart
              size={170}
              slices={[
                { key: 'p', label: 'Principal', value: amount, color: '#0A84FF', emoji: '🏦' },
                { key: 'i', label: 'Interest', value: r.interest, color: '#FF9F0A', emoji: '📈' },
              ]}
              center={
                <>
                  <span className="pie-sub">Interest</span>
                  <b>{num((r.interest / r.total) * 100, 0)}%</b>
                  <span className="pie-sub">of what you pay</span>
                </>
              }
              money={money}
            />
          </div>
          {pp.saved > 0 && (
            <motion.div className="calc-tip" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
              💡 Pay <b>{money(extra)}</b> more each month and save <b>{money(pp.saved)}</b> in interest — the loan ends <b>{pp.monthsSooner} months</b> sooner.
            </motion.div>
          )}
          <button className="btn block mt" onClick={() => setShowYears((s) => !s)}>
            {showYears ? 'Hide' : 'Show'} year-by-year
          </button>
          <AnimatePresence>
            {showYears && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} style={{ overflow: 'hidden' }}>
                <div className="calc-table">
                  <div className="calc-tr head">
                    <span>Year</span>
                    <span>Principal</span>
                    <span>Interest</span>
                    <span>Left</span>
                  </div>
                  {r.years.map((y) => (
                    <div key={y.year} className="calc-tr">
                      <span>{y.year}</span>
                      <span>{num(Math.round(y.principal))}</span>
                      <span>{num(Math.round(y.interest))}</span>
                      <span>{num(Math.round(y.balance))}</span>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}
      <p className="note">Estimates using the standard reducing-balance EMI formula. Your bank's fees and rounding may differ slightly.</p>
    </Sheet>
  )
}

// ───────── SIP ─────────
export function SipCalculator({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [mode, setMode] = useState<'sip' | 'goal' | 'lump'>('sip')
  const [monthly, setMonthly] = useState(5000)
  const [target, setTarget] = useState(1000000)
  const [lump, setLump] = useState(100000)
  const [ret, setRet] = useState(12)
  const [years, setYears] = useState(10)
  const [step, setStep] = useState(0)
  const need = useMemo(() => sipForGoal(target, ret, years), [target, ret, years])
  const r = useMemo(() => (mode === 'lump' ? { ...lumpsum(lump, ret, years), years: [] } : sip(mode === 'goal' ? need : monthly, ret, years, mode === 'sip' ? step : 0)), [mode, lump, monthly, need, ret, years, step])
  const maxV = Math.max(1, ...r.years.map((y) => y.value))
  return (
    <Sheet open={open} onClose={onClose} title="SIP calculator" full>
      <Segmented
        value={mode}
        onChange={setMode}
        options={[
          { value: 'sip', label: 'Monthly SIP' },
          { value: 'goal', label: 'Reach a goal' },
          { value: 'lump', label: 'Lumpsum' },
        ]}
      />
      <div className="calc-hero">
        <span className="muted">{mode === 'goal' ? 'Invest every month' : `In ${years} years you could have`}</span>
        <b>
          <Big v={mode === 'goal' ? need : r.value} />
        </b>
        <span className="muted">
          {mode === 'goal' ? `to reach ${money(target)} in ${years} years` : `invested ${money(r.invested)} · gains ${money(r.gains)}`}
        </span>
      </div>
      {mode === 'sip' && <Slide label="Monthly investment" value={monthly} onChange={setMonthly} min={500} max={200000} step={500} suffix={getCurrency()} />}
      {mode === 'goal' && <Slide label="Target amount" value={target} onChange={setTarget} min={10000} max={50000000} step={10000} suffix={getCurrency()} />}
      {mode === 'lump' && <Slide label="One-time investment" value={lump} onChange={setLump} min={1000} max={10000000} step={1000} suffix={getCurrency()} />}
      <Slide label="Expected return (per year)" value={ret} onChange={setRet} min={1} max={30} step={0.5} suffix="%" />
      <Slide label="Time period (years)" value={years} onChange={setYears} min={1} max={40} step={1} />
      {mode === 'sip' && <Slide label="Increase every year (step-up)" value={step} onChange={setStep} min={0} max={25} step={1} suffix="%" />}

      <div className="card mt">
        <PieChart
          size={170}
          slices={[
            { key: 'i', label: 'You invest', value: r.invested, color: '#0A84FF', emoji: '💰' },
            { key: 'g', label: 'Growth', value: Math.max(0, r.gains), color: '#30D158', emoji: '🌱' },
          ]}
          center={
            <>
              <span className="pie-sub">Growth</span>
              <b>{num(r.value ? (Math.max(0, r.gains) / r.value) * 100 : 0, 0)}%</b>
              <span className="pie-sub">of the total</span>
            </>
          }
          money={money}
        />
      </div>

      {r.years.length > 0 && (
        <>
          <div className="section-title sm">How it grows</div>
          <div className="card calc-bars">
            {r.years.map((y, i) => (
              <div key={y.year} className="calc-bar" title={`Year ${y.year}: ${money(y.value)}`}>
                <motion.i className="v" initial={{ height: 0 }} animate={{ height: `${(y.value / maxV) * 100}%` }} transition={{ delay: i * 0.03, type: 'spring', stiffness: 120, damping: 18 }}>
                  <motion.i className="inv" initial={{ height: 0 }} animate={{ height: `${(y.invested / y.value) * 100}%` }} transition={{ delay: 0.2 + i * 0.03 }} />
                </motion.i>
                {(r.years.length <= 12 || y.year % 5 === 0) && <small>{y.year}</small>}
              </div>
            ))}
          </div>
          <div className="calc-legend">
            <span>
              <i style={{ background: '#0A84FF' }} /> Invested
            </span>
            <span>
              <i style={{ background: '#30D158' }} /> Growth
            </span>
          </div>
        </>
      )}
      {mode === 'sip' && step === 0 && (
        <motion.div className="calc-tip" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          💡 Raising your SIP by just 10% a year would give <b>{money(sip(monthly, ret, years, 10).value)}</b> instead of {money(r.value)}.
        </motion.div>
      )}
      <p className="note">Returns are not guaranteed; markets go up and down. This is an estimate, not financial advice.</p>
    </Sheet>
  )
}

/** the two calculator cards (Investments screen) */
export function CalculatorCards() {
  const [open, setOpen] = useState<'emi' | 'sip' | null>(null)
  return (
    <>
      <div className="calc-cards">
        <motion.button whileTap={{ scale: 0.96 }} whileHover={{ y: -3 }} className="calc-card emi" onClick={() => setOpen('emi')}>
          <span className="calc-card-e">🏦</span>
          <b>EMI calculator</b>
          <small>Loan, car or home: monthly payment & total interest</small>
        </motion.button>
        <motion.button whileTap={{ scale: 0.96 }} whileHover={{ y: -3 }} className="calc-card sip" onClick={() => setOpen('sip')}>
          <span className="calc-card-e">🌱</span>
          <b>SIP calculator</b>
          <small>How monthly investing grows, or what a goal needs</small>
        </motion.button>
      </div>
      <EmiCalculator open={open === 'emi'} onClose={() => setOpen(null)} />
      <SipCalculator open={open === 'sip'} onClose={() => setOpen(null)} />
    </>
  )
}
