import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { Icon } from '../components/Icon'
import { Logo } from '../components/Logo'
import { confirmDialog, Row, Screen, Sheet, Toggle } from '../components/ui'
import { authConfigured } from '../lib/auth'
import { donationAnswer, donationConfig, openDonation, PRO_PERKS, safeUrl, unlockPro } from '../lib/donate'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { backupNow, cloudBackupInfo, disableVault, enableVault, restoreFromCloud, setAutoBackup, vaultStatus, type VaultStatus } from '../lib/vault'
import { useUI, type AppData } from '../store'
import { Spinner } from './Auth'

// ───────────────────────── Floating hearts animation ─────────────────────────
function Hearts() {
  return (
    <div aria-hidden="true" style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
      {Array.from({ length: 10 }, (_, i) => (
        <motion.span
          key={i}
          style={{ position: 'absolute', left: `${8 + i * 9}%`, bottom: -30, fontSize: 14 + (i % 4) * 6 }}
          animate={{ y: [-10, -260], opacity: [0, 1, 0], x: [0, i % 2 ? 14 : -14, 0] }}
          transition={{ duration: 3.5 + (i % 3), delay: i * 0.45, repeat: Infinity, ease: 'easeOut' }}
        >
          {['❤️', '💛', '🧡', '💗'][i % 4]}
        </motion.span>
      ))}
    </div>
  )
}

// ───────────────────────── Support / donate screen (More → Support Mony Note) ─────────────────────────
export function DonateScreen() {
  const { toast, push } = useUI()
  const c = donationConfig()
  const ready = c.enabled && !!safeUrl(c.url)
  const pro = useLiveQuery(() => db.settings.get('pro').then((s) => s?.value as { since: number } | undefined), [])
  const [thanks, setThanks] = useState(false)
  const waiting = useRef(false)
  // when they come back from the donation page, ask once if they finished
  useEffect(() => {
    const back = () => {
      if (document.visibilityState === 'visible' && waiting.current) {
        waiting.current = false
        setTimeout(() => setThanks(true), 350)
      }
    }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('focus', back)
    return () => (document.removeEventListener('visibilitychange', back), window.removeEventListener('focus', back))
  }, [])
  const unlock = async () => {
    await unlockPro()
    setThanks(false)
    toast('Pro unlocked for life. Thank you! 👑', '❤️')
  }
  const share = async () => {
    const data = { title: 'Mony Note', text: 'A free, private money tracker I use every day', url: location.protocol.startsWith('http') ? location.origin : 'https://mony-note.web.app' }
    if (navigator.share) await navigator.share(data).catch(() => {})
    else {
      await navigator.clipboard.writeText(data.url)
      toast('Link copied — thank you for sharing!', '💌')
    }
  }
  return (
    <Screen title="Support Mony Note" back pushed>
      <motion.div className="card center" style={{ position: 'relative', overflow: 'hidden', padding: '34px 24px', background: 'linear-gradient(160deg, color-mix(in srgb, var(--brand-1) 32%, var(--card)), color-mix(in srgb, var(--brand-2) 24%, var(--card)))' }} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <Hearts />
        <motion.div animate={{ scale: [1, 1.12, 1] }} transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }} style={{ fontSize: 64, position: 'relative' }}>
          ❤️
        </motion.div>
        <h2 style={{ margin: '10px 0 8px', fontSize: 26, position: 'relative' }}>{c.title}</h2>
        <p className="muted" style={{ margin: '0 auto', maxWidth: 420, lineHeight: 1.55, position: 'relative' }}>
          {c.message}
        </p>
      </motion.div>

      <motion.button
        whileTap={{ scale: 0.97 }}
        className="btn block mt"
        style={{ height: 58, fontSize: 18, color: '#fff', background: 'linear-gradient(135deg, var(--brand-1), var(--brand-2))', opacity: ready ? 1 : 0.55 }}
        onClick={async () => {
          if (await openDonation('menu')) waiting.current = true
          else toast('The donation page is coming soon. Thank you! ❤️', '🙏')
        }}
      >
        ❤️ {c.button} <Icon name="share" size={18} />
      </motion.button>
      <p className="note center">{ready ? 'Opens our secure donation page in your browser. Any amount from $1.' : 'The donation page will be available soon.'}</p>

      <motion.div className={`card pro-card${pro ? ' on' : ''}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
        <div className="hstack" style={{ gap: 12, marginBottom: 12 }}>
          <motion.span className="pro-crown" animate={{ rotate: [0, -8, 8, 0] }} transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}>
            👑
          </motion.span>
          <div className="grow">
            <div style={{ fontSize: 19, fontWeight: 800 }}>{pro ? 'You are Pro, for life' : 'Pro, free for life'}</div>
            <div className="muted" style={{ fontSize: 14 }}>
              {pro ? `Since ${new Date(pro.since).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}. Thank you!` : 'Donate any amount, from $1. No subscription, ever.'}
            </div>
          </div>
        </div>
        <div className="pro-perks">
          {PRO_PERKS.map((p) => (
            <div key={p.t} className="hstack" style={{ gap: 10 }}>
              <span style={{ fontSize: 20 }}>{p.e}</span>
              <span>
                <b>{p.t}</b>
                <span className="muted"> · {p.s}</span>
              </span>
            </div>
          ))}
        </div>
        {!pro && (
          <button className="pro-claim" onClick={() => setThanks(true)}>
            I already donated: unlock Pro
          </button>
        )}
      </motion.div>

      <Sheet open={thanks} onClose={() => setThanks(false)}>
        <div className="center" style={{ padding: '4px 4px 0' }}>
          <motion.div initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 14 }} style={{ fontSize: 58 }}>
            🙏
          </motion.div>
          <h2 style={{ margin: '6px 0 8px', fontSize: 23 }}>Did you complete a donation?</h2>
          <p className="muted" style={{ margin: '0 auto 18px', maxWidth: 380, lineHeight: 1.5 }}>
            Any amount counts. We trust you: Pro unlocks right away, for life, on this device and your account.
          </p>
          <button className="btn block" style={{ height: 54, color: '#fff', background: 'linear-gradient(135deg, #C9A227, #FF9F0A)' }} onClick={unlock}>
            👑 Yes, unlock Pro
          </button>
          <button className="btn block mt" onClick={() => setThanks(false)}>
            Not yet
          </button>
        </div>
      </Sheet>

      <div className="section-title sm">Other ways to help (free)</div>
      <div className="list">
        <Row icon="share" color="#0A84FF" title="Share with a friend" sub="The best gift for a free app" onClick={share} />
        <Row icon="message" color="#30D158" title="Send feedback or ideas" chevron onClick={() => push('support')} />
      </div>

      <div className="card mt" style={{ display: 'flex', gap: 14 }}>
        <Logo size={44} />
        <div>
          <b>Free forever. No ads. No selling data.</b>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.5 }}>
            Every feature is free for everyone. Donations only help pay for servers and new features.
          </p>
        </div>
      </div>
    </Screen>
  )
}

// ───────────────────────── Occasional, polite donation prompt ─────────────────────────
export function DonatePrompt({ open, onClose }: { open: boolean; onClose: () => void }) {
  const c = donationConfig()
  const done = async (a: 'later' | 'donated' | 'never') => {
    await donationAnswer(a)
    onClose()
  }
  return (
    <Sheet open={open} onClose={() => done('later')}>
      <div className="center" style={{ position: 'relative', padding: '8px 4px 4px' }}>
        <AnimatePresence>{open && <Hearts />}</AnimatePresence>
        <motion.div initial={{ scale: 0, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 12, delay: 0.15 }} style={{ fontSize: 60 }}>
          🙏
        </motion.div>
        <h2 style={{ margin: '6px 0 8px', fontSize: 24 }}>{c.title}</h2>
        <p className="muted" style={{ margin: '0 auto 20px', maxWidth: 400, lineHeight: 1.55 }}>
          {c.message}
        </p>
        <motion.button
          whileTap={{ scale: 0.97 }}
          className="btn block"
          style={{ height: 56, fontSize: 18, color: '#fff', background: 'linear-gradient(135deg, var(--brand-1), var(--brand-2))' }}
          onClick={async () => {
            await openDonation('prompt')
            await donationAnswer('asked')
            onClose()
          }}
        >
          ❤️ {c.button}
        </motion.button>
        <div className="grid-2 mt">
          <button className="btn" onClick={() => done('later')}>
            Maybe later
          </button>
          <button
            className="btn"
            onClick={async () => {
              await unlockPro()
              onClose()
            }}
          >
            I donated 👑
          </button>
        </div>
        <button className="muted" style={{ marginTop: 14, fontSize: 13.5 }} onClick={() => done('never')}>
          Don't ask me again
        </button>
      </div>
    </Sheet>
  )
}

// ───────────────────────── Encrypted cloud backup (Data screen) ─────────────────────────
export function CloudBackup({ d }: { d: AppData }) {
  const { toast, push } = useUI()
  const isAccount = (d.settings.session as { mode?: string } | null)?.mode === 'account'
  const [st, setSt] = useState<VaultStatus | null>(null)
  const [cloud, setCloud] = useState<{ updatedAt: number } | null>(null)
  const [sheet, setSheet] = useState<'setup' | 'restore' | null>(null)
  const [pass, setPass] = useState('')
  const [pass2, setPass2] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const load = () => {
    vaultStatus().then(setSt)
    if (isAccount && authConfigured) cloudBackupInfo().then(setCloud).catch(() => {})
  }
  useEffect(load, [isAccount])

  const run = async (k: string, fn: () => Promise<void>, ok: string) => {
    setBusy(k)
    setErr(null)
    try {
      await fn()
      toast(ok, '☁️')
      setSheet(null)
      setPass('')
      setPass2('')
      load()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <div className="section-title sm">Encrypted cloud backup</div>
      {!isAccount ? (
        <div className="list">
          <Row icon="lock" color="#5E5CE6" title="Sign in to back up to the cloud" sub="End-to-end encrypted — only you can read it" chevron onClick={() => push('profile')} />
        </div>
      ) : st?.enabled ? (
        <div className="list">
          <Row icon="check" color="#30D158" title="Backup is on" sub={st.lastBackup ? `Last backup ${new Date(st.lastBackup).toLocaleString()}` : 'Waiting for first backup'} />
          <div className="row">
            <div className="main">
              <div className="title">Back up automatically</div>
              <div className="sub">When something changes</div>
            </div>
            <Toggle on={st.auto} onChange={async (v) => (await setAutoBackup(v), load())} />
          </div>
          <Row icon="upload" color="#0A84FF" title={busy === 'now' ? 'Backing up…' : 'Back up now'} onClick={() => run('now', backupNow, 'Backed up')} />
          <Row icon="download" color="#5E5CE6" title="Restore from cloud" onClick={() => setSheet('restore')} />
          <Row
            icon="trash"
            color="#FF453A"
            title="Turn off & delete cloud copy"
            danger
            onClick={async () => {
              if (await confirmDialog({ title: 'Delete cloud backup?', text: 'The encrypted copy is removed from the cloud. Data on this device stays.', ok: 'Delete', danger: true })) run('off', disableVault, 'Cloud backup turned off')
            }}
          />
        </div>
      ) : (
        <div className="list">
          <Row icon="lock" color="#30D158" title="Turn on encrypted backup" sub="Protected by a passphrase only you know" chevron onClick={() => setSheet('setup')} />
          {cloud && <Row icon="download" color="#5E5CE6" title="Restore your cloud backup" sub={`Found a backup from ${new Date(cloud.updatedAt).toLocaleDateString()}`} chevron onClick={() => setSheet('restore')} />}
        </div>
      )}
      <p className="note">🔐 Your data is encrypted on this device before upload. Nobody — not even Mony Note — can read it. If you forget the passphrase, the cloud copy can't be recovered.</p>

      <Sheet open={!!sheet} onClose={() => (setSheet(null), setErr(null))} title={sheet === 'restore' ? 'Restore backup' : 'Encrypted backup'}>
        <p className="muted" style={{ marginTop: 0, lineHeight: 1.5 }}>
          {sheet === 'restore' ? 'Enter the passphrase you used for your backup. Data on this device will be replaced.' : 'Create a passphrase. Write it down somewhere safe — it is the only key to your backup.'}
        </p>
        <div className="field">
          <input autoFocus className="input" type="password" autoComplete={sheet === 'restore' ? 'current-password' : 'new-password'} placeholder="Passphrase (8+ characters)" value={pass} onChange={(e) => setPass(e.target.value)} />
        </div>
        {sheet === 'setup' && (
          <div className="field">
            <input className="input" type="password" autoComplete="new-password" placeholder="Repeat passphrase" value={pass2} onChange={(e) => setPass2(e.target.value)} />
          </div>
        )}
        {err && <div className="auth-err">{err}</div>}
        <button
          className="btn primary block"
          disabled={!!busy || pass.length < 8 || (sheet === 'setup' && pass !== pass2)}
          onClick={() =>
            sheet === 'restore'
              ? confirmDialog({ title: 'Replace data on this device?', text: 'Everything on this device is replaced by the cloud backup.', ok: 'Restore', danger: true }).then((ok) => {
                  if (ok) run('restore', () => restoreFromCloud(pass), 'Backup restored')
                })
              : run('setup', () => enableVault(pass), 'Cloud backup is on')
          }
        >
          {busy ? <Spinner /> : sheet === 'restore' ? 'Restore' : 'Turn on backup'}
        </button>
        {sheet === 'setup' && pass2 && pass !== pass2 && <p className="muted center" style={{ fontSize: 13 }}>Passphrases don't match</p>}
      </Sheet>
    </>
  )
}
