import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { onSyncStatus, syncStatus, type SyncProgress } from '../lib/sync'

/**
 * Progress bar while a sync brings your records onto this device (signing in again, a new phone).
 * Replaces the stream of alerts about old data: one calm bar, then "All synced".
 */
export function SyncBar() {
  const [p, setP] = useState<SyncProgress | null>(() => syncStatus().progress ?? null)
  const [doneN, setDoneN] = useState<number | null>(null)
  const last = useRef<SyncProgress | null>(null)
  useEffect(
    () =>
      onSyncStatus((s) => {
        if (s.state === 'syncing' && s.progress?.big) {
          last.current = s.progress
          setDoneN(null)
          setP(s.progress)
          return
        }
        if (last.current) {
          // finished (or stopped): show "All synced" for a moment if it worked
          const total = last.current.phase === 'merge' ? last.current.total : null
          last.current = null
          setP(null)
          if (s.state === 'synced') {
            setDoneN(total ?? 0)
            setTimeout(() => setDoneN(null), 2200)
          }
        }
      }),
    [],
  )
  const show = !!p || doneN != null
  const pct = doneN != null ? 1 : Math.max(0.03, Math.min(1, p?.pct ?? 0))
  const label =
    doneN != null
      ? `All synced${doneN ? ` · ${doneN.toLocaleString()} records` : ''}`
      : p?.phase === 'merge'
        ? `Syncing your data · ${p.done.toLocaleString()} of ${p.total.toLocaleString()}`
        : 'Downloading your data…'
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="toast glass sync-bar"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(pct * 100)}
          aria-label="Sync progress"
          initial={{ opacity: 0, y: -18, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -10, scale: 0.97, transition: { duration: 0.18 } }}
          transition={{ type: 'spring', stiffness: 460, damping: 34 }}
        >
          <div className="sync-bar-top">
            <span style={{ fontSize: 18 }}>{doneN != null ? '✅' : '☁️'}</span>
            <span className="sync-bar-txt">{label}</span>
            <span className="sync-bar-pct num">{Math.round(pct * 100)}%</span>
          </div>
          <div className="sync-bar-track">
            <motion.div className="sync-bar-fill" initial={false} animate={{ scaleX: pct }} transition={{ duration: 0.25, ease: 'easeOut' }} />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
