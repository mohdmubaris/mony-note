import { motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { Icon } from '../components/Icon'
import { AppleIcon, FacebookIcon, GoogleIcon } from '../components/Logo'
import { confirmDialog, Row, Screen, Sheet } from '../components/ui'
import { setSetting } from '../db'
import { authConfigured, MIN_PASSWORD, changePassword, deleteUser, passwordStrength, reauthWithPassword, reauthWithSocial, resendVerification, signOutUser, updateName, watchUser, type AppUser } from '../lib/auth'
import { compressImage } from '../lib/ocr'
import { deleteMyCloudData, onSyncStatus, syncNow, syncStatus, type SyncStatus } from '../lib/sync'
import { useUI, type AppData } from '../store'
import { Spinner } from './Auth'

export interface Profile {
  name?: string
  email?: string
  phone?: string
  country?: string
  birthday?: string
  avatar?: string
}

export interface Session {
  mode: 'guest' | 'account'
  uid?: string
  provider?: AppUser['provider']
}

export function Avatar({ profile, size = 64 }: { profile?: Profile; size?: number }) {
  const initials = (profile?.name || profile?.email || '🙂')
    .split(/[\s@]/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join('')
  return profile?.avatar ? (
    <img className="avatar" src={profile.avatar} alt="Profile" width={size} height={size} style={{ width: size, height: size }} />
  ) : (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.38 }}>
      {initials || '🙂'}
    </span>
  )
}

function ago(t: number) {
  const s = Math.round((Date.now() - t) / 1000)
  return s < 45 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : new Date(t).toLocaleDateString()
}

/** Sync with my other devices: status + "Sync now" */
export function SyncRow() {
  const { toast } = useUI()
  const [s, setS] = useState<SyncStatus>(syncStatus)
  const [, tick] = useState(0)
  useEffect(() => onSyncStatus(setS), [])
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 30000)
    return () => clearInterval(t)
  }, [])
  const sub =
    s.state === 'syncing'
      ? 'Syncing…'
      : s.state === 'offline'
        ? 'Offline · changes will sync when you are back online'
        : s.state === 'verify'
          ? 'Confirm your e-mail to turn on sync · tap to send the link again'
          : s.state === 'error'
            ? 'Could not sync · tap to try again'
          : s.state === 'off'
            ? 'Starting…'
            : `On · all your devices are up to date · ${s.at ? ago(s.at) : ''}`
  return (
    <Row
      icon="repeat"
      color={s.state === 'error' ? '#FF453A' : s.state === 'offline' || s.state === 'verify' ? '#FF9F0A' : '#0A84FF'}
      title="Sync across devices"
      sub={sub}
      end={s.state === 'syncing' ? <Spinner size={16} /> : <span className="muted" style={{ fontSize: 13 }}>Sync now</span>}
      onClick={async () => {
        if (s.state === 'verify') {
          await resendVerification().catch(() => {})
          return toast('Check your e-mail and tap the link, then come back here', '📧')
        }
        const n = await syncNow()
        const st = syncStatus()
        toast(st.state === 'synced' ? (n ? `Synced · ${n} update${n === 1 ? '' : 's'} from other devices` : 'Everything is up to date') : st.state === 'offline' ? 'You are offline' : 'Could not sync, try again', st.state === 'synced' ? '☁️' : '⚠️')
      }}
    />
  )
}

/** Keeps the signed-in Firebase user available to screens */
export function useAuthUser() {
  const [u, setU] = useState<AppUser | null>(null)
  useEffect(() => watchUser(setU), [])
  return u
}

export function ProfileScreen({ d }: { d: AppData }) {
  const { toast } = useUI()
  const profile = (d.settings.profile as Profile) ?? {}
  const session = d.settings.session as Session | undefined
  const user = useAuthUser()
  const isAccount = session?.mode === 'account'
  const [p, setP] = useState<Profile>(profile)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [pwOpen, setPwOpen] = useState(false)
  const [delOpen, setDelOpen] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const up = (x: Partial<Profile>) => {
    setP((s) => ({ ...s, ...x }))
    setDirty(true)
  }

  const save = async () => {
    setSaving(true)
    try {
      await setSetting('profile', p)
      if (isAccount && p.name !== profile.name) await updateName(p.name ?? '').catch(() => {})
      setDirty(false)
      toast('Profile saved', '✅')
    } finally {
      setSaving(false)
    }
  }

  const signOut = async () => {
    if (!(await confirmDialog({ title: 'Sign out?', text: 'Your data stays on this device. Sign in again any time.', ok: 'Sign out' }))) return
    await signOutUser().catch(() => {})
    await setSetting('session', null)
  }

  const provider = session?.provider ?? 'guest'
  const ProvIcon = provider === 'google' ? GoogleIcon : provider === 'apple' ? AppleIcon : provider === 'facebook' ? FacebookIcon : null

  return (
    <Screen
      title="Profile"
      back
      pushed
      right={
        dirty && (
          <motion.button initial={{ scale: 0 }} animate={{ scale: 1 }} whileTap={{ scale: 0.9 }} className="pill-btn" style={{ background: 'var(--accent)', color: '#fff', padding: '0 18px', border: 0 }} onClick={save}>
            {saving ? <Spinner size={16} /> : 'Save'}
          </motion.button>
        )
      }
    >
      <div className="center" style={{ marginBottom: 22 }}>
        <motion.button whileTap={{ scale: 0.95 }} onClick={() => file.current?.click()} style={{ position: 'relative', display: 'inline-block' }} aria-label="Change profile photo">
          <motion.div key={p.avatar} initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 18 }}>
            <Avatar profile={p} size={112} />
          </motion.div>
          <span style={{ position: 'absolute', right: 0, bottom: 4, width: 36, height: 36, borderRadius: '50%', background: 'var(--accent)', color: '#fff', display: 'grid', placeItems: 'center', border: '3px solid var(--bg)' }}>
            <Icon name="camera" size={17} />
          </span>
        </motion.button>
        <input
          ref={file}
          hidden
          type="file"
          accept="image/*"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) up({ avatar: await compressImage(f, 360) })
          }}
        />
        <div style={{ fontSize: 22, fontWeight: 750, marginTop: 10 }}>{p.name || 'Your name'}</div>
        <div className="hstack muted" style={{ justifyContent: 'center', gap: 6, fontSize: 14 }}>
          {ProvIcon && <ProvIcon size={15} />}
          {isAccount ? user?.email ?? p.email ?? 'Signed in' : 'Guest · data on this device'}
        </div>
        {p.avatar && (
          <button className="muted" style={{ fontSize: 13, marginTop: 6 }} onClick={() => up({ avatar: undefined })}>
            Remove photo
          </button>
        )}
      </div>

      <div className="section-title sm">Details</div>
      <div className="card">
        <div className="field">
          <label>Full name</label>
          <input className="input" autoComplete="name" value={p.name ?? ''} onChange={(e) => up({ name: e.target.value })} />
        </div>
        <div className="field">
          <label>Email</label>
          <input className="input" type="email" autoComplete="email" value={(isAccount ? user?.email : p.email) ?? ''} disabled={isAccount} onChange={(e) => up({ email: e.target.value })} style={{ opacity: isAccount ? 0.7 : 1 }} />
        </div>
        <div className="grid-2">
          <div className="field">
            <label>Phone</label>
            <input className="input" type="tel" autoComplete="tel" placeholder="+971 50 000 0000" value={p.phone ?? ''} onChange={(e) => up({ phone: e.target.value })} />
          </div>
          <div className="field">
            <label>Country</label>
            <input className="input" autoComplete="country-name" placeholder="United Arab Emirates" value={p.country ?? ''} onChange={(e) => up({ country: e.target.value })} />
          </div>
        </div>
        <div className="field" style={{ marginBottom: 0 }}>
          <label>Birthday</label>
          <input className="input" type="date" value={p.birthday ?? ''} onChange={(e) => up({ birthday: e.target.value })} />
        </div>
      </div>
      {dirty && (
        <motion.button initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="btn primary block mt" onClick={save}>
          {saving ? <Spinner /> : 'Save changes'}
        </motion.button>
      )}

      <div className="section-title sm">Account</div>
      {isAccount ? (
        <div className="list">
          <SyncRow />
          {user && !user.verified && provider === 'password' && (
            <Row icon="mail" color="#FF9F0A" title="Verify your email" sub="Tap to resend the verification link" onClick={async () => (await resendVerification().catch(() => {}), toast('Verification email sent', '📧'))} />
          )}
          {provider === 'password' && <Row icon="lock" color="#30D158" title="Change password" chevron onClick={() => setPwOpen(true)} />}
          <Row icon="back" color="#8E8E93" title="Sign out" onClick={signOut} />
          <Row
            icon="trash"
            color="#FF453A"
            title="Delete account"
            danger
            onClick={() => setDelOpen(true)}
          />
        </div>
      ) : (
        <>
          <motion.button
            whileTap={{ scale: 0.98 }}
            className="card"
            onClick={() => setSetting('session', null)}
            style={{ width: '100%', textAlign: 'left', display: 'flex', gap: 14, alignItems: 'center', background: 'linear-gradient(135deg, color-mix(in srgb, var(--brand-1) 26%, var(--card)), color-mix(in srgb, var(--brand-2) 22%, var(--card)))' }}
          >
            <span style={{ fontSize: 34 }}>☁️</span>
            <div className="grow">
              <div style={{ fontWeight: 700 }}>Sign in or create an account</div>
              <div className="muted" style={{ fontSize: 14 }}>
                Use Apple, Google, Facebook or email. Your data on this device is kept.
              </div>
            </div>
            <Icon name="chev" style={{ color: 'var(--text-3)' }} />
          </motion.button>
          {!authConfigured && <p className="note">Online accounts will be available once the cloud service is connected.</p>}
        </>
      )}

      <ChangePassword open={pwOpen} onClose={() => setPwOpen(false)} />
      <DeleteAccount open={delOpen} onClose={() => setDelOpen(false)} provider={provider} />
    </Screen>
  )
}

function ChangePassword({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { toast } = useUI()
  const [cur, setCur] = useState('')
  const [next, setNext] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const s = passwordStrength(next)
  return (
    <Sheet open={open} onClose={onClose} title="Change password">
      <div className="field">
        <label>Current password</label>
        <input className="input" type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} />
      </div>
      <div className="field">
        <label>New password</label>
        <input className="input" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        {next && <div style={{ fontSize: 12, fontWeight: 600, color: s >= 3 ? 'var(--green)' : s >= 2 ? 'var(--orange)' : 'var(--red)' }}>{['Too weak', 'Weak', 'Okay', 'Strong', 'Very strong'][s]}</div>}
      </div>
      {err && <div className="auth-err">{err}</div>}
      <button
        className="btn primary block"
        disabled={busy || !cur || next.length < MIN_PASSWORD}
        onClick={async () => {
          setBusy(true)
          setErr(null)
          try {
            await changePassword(cur, next)
            toast('Password changed', '🔒')
            setCur('')
            setNext('')
            onClose()
          } catch (e) {
            setErr((e as Error).message)
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy ? <Spinner /> : 'Update password'}
      </button>
    </Sheet>
  )
}

/** Delete the account: password again (e-mail accounts), then the online data, then the account itself. */
function DeleteAccount({ open, onClose, provider }: { open: boolean; onClose: () => void; provider: AppUser['provider'] | undefined }) {
  const { toast } = useUI()
  const needsPassword = provider === 'password'
  const social = provider === 'google' || provider === 'apple' || provider === 'facebook' ? provider : null
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  return (
    <Sheet open={open} onClose={onClose} title="Delete account">
      <p className="muted" style={{ marginTop: 0 }}>
        Your online account and everything synced or backed up online will be permanently deleted. Data on this device stays until you remove it in Data settings.
      </p>
      {needsPassword && (
        <div className="field">
          <label>Your password</label>
          <input className="input" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        </div>
      )}
      {social && <p className="muted">To confirm it's you, {social === 'apple' ? 'Apple' : social === 'google' ? 'Google' : 'Facebook'} will ask you to sign in once more.</p>}
      {err && <div className="auth-err">{err}</div>}
      <button
        className="btn danger block"
        disabled={busy || (needsPassword && !pw)}
        onClick={async () => {
          setBusy(true)
          setErr(null)
          try {
            if (needsPassword) await reauthWithPassword(pw)
            else if (social) await reauthWithSocial(social)
            await deleteMyCloudData()
            await deleteUser()
            await setSetting('session', null)
            setPw('')
            onClose()
            toast('Your account was deleted', '🗑️')
          } catch (e) {
            setErr((e as Error).message || 'Could not delete the account. Please try again.')
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy ? <Spinner /> : 'Delete my account'}
      </button>
    </Sheet>
  )
}
