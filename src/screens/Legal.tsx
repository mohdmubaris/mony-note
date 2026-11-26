import { motion } from 'framer-motion'
import { Screen } from '../components/ui'
import { CONTACT_EMAIL, PRIVACY, TERMS, UPDATED, type LegalDocDef } from '../lib/legal'

export function LegalBody({ doc }: { doc: LegalDocDef }) {
  return (
    <>
      <p className="muted" style={{ margin: '0 4px 10px', fontSize: 14 }}>
        Last updated: {UPDATED}
      </p>
      <p style={{ margin: '0 4px 16px', fontSize: 16.5, lineHeight: 1.55 }}>{doc.intro}</p>
      <div className="vstack">
        {doc.sections.map((s, i) => (
          <motion.div key={s.h} className="card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.03 }}>
            <b style={{ fontSize: 17 }}>{s.h}</b>
            {s.p.map((p, j) => (
              <p key={j} className="muted" style={{ margin: '8px 0 0', lineHeight: 1.6, fontSize: 15 }}>
                {p}
              </p>
            ))}
          </motion.div>
        ))}
      </div>
      <p className="note center">
        Questions? <a href={`mailto:${CONTACT_EMAIL}`} style={{ color: 'var(--accent)' }}>{CONTACT_EMAIL}</a>
      </p>
    </>
  )
}

export function LegalScreen({ doc }: { doc: 'privacy' | 'terms' }) {
  const d = doc === 'privacy' ? PRIVACY : TERMS
  return (
    <Screen title={d.title} back pushed>
      <LegalBody doc={d} />
    </Screen>
  )
}
