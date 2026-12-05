import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { publicConfig, type PublicConfig } from '../lib/cloud'
import { Icon } from '../components/Icon'
import { AppleIcon, FacebookIcon, GoogleIcon, Logo } from '../components/Logo'
import { Segmented, Sheet } from '../components/ui'
import { PRIVACY, TERMS } from '../lib/legal'
import { LegalBody } from './Legal'
import { authConfigured, MIN_PASSWORD, nativeSocialAvailable, passwordStrength, sendReset, signIn, signInWith, signUp, type AppUser, type SocialProvider } from '../lib/auth'

type Mode = 'signin' | 'signup' | 'forgot'

export function AuthScreen({ onAuthed, onGuest }: { onAuthed: (u: AppUser, remember: boolean) => void; onGuest: () => void }) {
  const [mode, setMode] = useState<Mode>('signin')
  const [name, setName] = useState('')
  const [email, setEmail] = useState(() => localStorage.getItem('last-email') ?? '')
  const [pw, setPw] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [remember, setRemember] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [shake, setShake] = useState(0)
  const [legal, setLegal] = useState<'privacy' | 'terms' | null>(null)
  // which sign-in methods the owner enabled in the admin dashboard
  const [methods, setMethods] = useState<PublicConfig['auth'] | null>(null)
  useEffect(() => {
    publicConfig().then((c) => setMethods(c.auth ?? null))
  }, [])
  // inside the iPhone / Android apps, web pop-up sign-in (Google, Apple, Facebook) is blocked by the
  // providers ("disallowed_useragent"), so the apps offer e-mail sign-in; the website shows all of them
  const nativeApp = !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
  // phone app: Google (iPhone + Android) and Apple (iPhone) use the native sign-in sheets; Facebook only on the web
  const show = (p: 'email' | 'google' | 'apple' | 'facebook') =>
    (p === 'email' || (authConfigured && (!nativeApp || (p !== 'facebook' && nativeSocialAvailable(p))))) && (!methods || methods[p] !== false)
  const anySocial = show('apple') || show('google') || show('facebook')

  const fail = (e: unknown) => {
    setErr((e as Error).message)
    setShake((s) => s + 1)
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr(null)
    if (mode === 'forgot') {
      if (!/^\S+@\S+\.\S+$/.test(email)) return fail(new Error('Enter the email you signed up with.'))
      setBusy('form')
      try {
        await sendReset(email)
        setSent(true)
      } catch (x) {
        fail(x)
      } finally {
        setBusy(null)
      }
      return
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) return fail(new Error('Enter a valid email address.'))
    if (mode === 'signup' && pw.length < MIN_PASSWORD) return fail(new Error(`Use at least ${MIN_PASSWORD} characters for your password (a short sentence works well).`))
    if (!pw) return fail(new Error('Enter your password.'))
    setBusy('form')
    try {
      const u = mode === 'signin' ? await signIn(email, pw, remember) : await signUp(name, email, pw, remember)
      if (remember) localStorage.setItem('last-email', email.trim())
      else localStorage.removeItem('last-email')
      onAuthed(u, remember)
    } catch (x) {
      fail(x)
    } finally {
      setBusy(null)
    }
  }

  const social = async (p: SocialProvider) => {
    setErr(null)
    setBusy(p)
    try {
      onAuthed(await signInWith(p, remember), remember)
    } catch (x) {
      fail(x)
    } finally {
      setBusy(null)
    }
  }

  const strength = passwordStrength(pw)
  const strengthLabel = ['Too weak', 'Weak', 'Okay', 'Strong', 'Very strong'][strength]
  const strengthColor = ['var(--red)', 'var(--red)', 'var(--orange)', 'var(--green)', 'var(--green)'][strength]

  return (
    <motion.div className="fullscreen auth-wrap" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.35 }} style={{ zIndex: 540 }}>
      <div className="auth-hero">
        <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 16 }}>
          <Logo size={84} />
        </motion.div>
        <h1>{mode === 'signup' ? 'Create your account' : mode === 'forgot' ? 'Reset password' : 'Welcome back'}</h1>
        <p className="muted">{mode === 'signup' ? 'Back up your money notes and use them on every device.' : mode === 'forgot' ? "We'll email you a link to set a new password." : 'Sign in to continue to Money Note.'}</p>
      </div>

      <motion.div className="auth-card glass" key={shake} animate={shake ? { x: [0, -10, 10, -6, 6, 0] } : {}} transition={{ duration: 0.4 }}>
        {!authConfigured && (
          <div className="auth-note">
            <Icon name="info" size={18} />
            <span>Online accounts aren't connected yet. You can use everything without an account; your data stays on this device.</span>
          </div>
        )}

        {mode !== 'forgot' && (
          <>
            {anySocial && (
              <div className="social">
                {show('apple') && (
                  <motion.button whileTap={{ scale: 0.97 }} type="button" className="social-btn apple" onClick={() => social('apple')} disabled={!!busy}>
                    {busy === 'apple' ? <Spinner /> : <AppleIcon />} Continue with Apple
                  </motion.button>
                )}
                {show('google') && (
                  <motion.button whileTap={{ scale: 0.97 }} type="button" className="social-btn google" onClick={() => social('google')} disabled={!!busy}>
                    {busy === 'google' ? <Spinner /> : <GoogleIcon />} Continue with Google
                  </motion.button>
                )}
                {show('facebook') && (
                  <motion.button whileTap={{ scale: 0.97 }} type="button" className="social-btn facebook" onClick={() => social('facebook')} disabled={!!busy}>
                    {busy === 'facebook' ? <Spinner /> : <FacebookIcon />} Continue with Facebook
                  </motion.button>
                )}
              </div>
            )}
            {show('email') && anySocial && (
              <div className="or">
                <span>or with email</span>
              </div>
            )}
          </>
        )}
        {mode !== 'forgot' && show('email') && (
          <>
            <Segmented
              value={mode}
              onChange={(m) => (setMode(m), setErr(null))}
              options={[
                { value: 'signin', label: 'Sign in' },
                { value: 'signup', label: 'Create account' },
              ]}
            />
          </>
        )}

        <AnimatePresence mode="wait">
          {!show('email') && mode !== 'forgot' ? null : mode === 'forgot' && sent ? (
            <motion.div key="sent" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="center" style={{ padding: '12px 4px' }}>
              <motion.div initial={{ y: 20, rotate: -20 }} animate={{ y: 0, rotate: 0 }} transition={{ type: 'spring' }} style={{ fontSize: 54 }}>
                📬
              </motion.div>
              <h3 style={{ margin: '8px 0 6px' }}>Check your inbox</h3>
              <p className="muted" style={{ lineHeight: 1.5, margin: '0 0 18px' }}>
                If an account exists for <b>{email}</b>, a reset link is on its way. Check spam too.
              </p>
              <button className="btn primary block" onClick={() => (setMode('signin'), setSent(false))}>
                Back to sign in
              </button>
            </motion.div>
          ) : (
            <motion.form key={mode} onSubmit={submit} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }} style={{ marginTop: 16 }} noValidate>
              {mode === 'signup' && (
                <Field icon="edit">
                  <input className="input" autoComplete="name" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} />
                </Field>
              )}
              <Field icon="mail">
                <input className="input" type="email" autoComplete="email" inputMode="email" placeholder="Email address" value={email} onChange={(e) => setEmail(e.target.value)} />
              </Field>
              {mode !== 'forgot' && (
                <Field icon="lock">
                  <input
                    className="input"
                    type={showPw ? 'text' : 'password'}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    placeholder={mode === 'signup' ? 'Create a password (8+ characters)' : 'Password'}
                    value={pw}
                    onChange={(e) => setPw(e.target.value)}
                    style={{ paddingRight: 48 }}
                  />
                  <button type="button" className="pw-eye" onClick={() => setShowPw((s) => !s)} aria-label={showPw ? 'Hide password' : 'Show password'}>
                    <Icon name={showPw ? 'eyeOff' : 'eye'} size={19} />
                  </button>
                </Field>
              )}
              {mode === 'signup' && pw && (
                <div style={{ margin: '-4px 4px 12px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 4 }}>
                    {[1, 2, 3, 4].map((n) => (
                      <motion.i key={n} animate={{ background: strength >= n ? strengthColor : 'var(--card-3)' }} style={{ height: 4, borderRadius: 2 }} />
                    ))}
                  </div>
                  <div style={{ fontSize: 12, marginTop: 4, color: strengthColor, fontWeight: 600 }}>{strengthLabel}</div>
                </div>
              )}

              {mode !== 'forgot' && (
                <div className="hstack" style={{ justifyContent: 'space-between', margin: '2px 2px 14px' }}>
                  <label className="hstack" style={{ gap: 8, cursor: 'pointer', fontSize: 14.5 }}>
                    <span
                      role="checkbox"
                      aria-checked={remember}
                      tabIndex={0}
                      onClick={() => setRemember((r) => !r)}
                      onKeyDown={(e) => e.key === ' ' && (e.preventDefault(), setRemember((r) => !r))}
                      style={{ width: 22, height: 22, borderRadius: 7, display: 'grid', placeItems: 'center', background: remember ? 'var(--accent)' : 'var(--card-2)', color: '#fff', transition: 'background .2s', border: remember ? 'none' : '1.5px solid var(--text-3)' }}
                    >
                      {remember && <Icon name="check" size={14} stroke={3.2} />}
                    </span>
                    <span onClick={() => setRemember((r) => !r)}>Remember me</span>
                  </label>
                  {mode === 'signin' && (
                    <button type="button" style={{ color: 'var(--accent)', fontWeight: 600, fontSize: 14.5 }} onClick={() => (setMode('forgot'), setErr(null))}>
                      Forgot password?
                    </button>
                  )}
                </div>
              )}

              <AnimatePresence>
                {err && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="auth-err">
                    {err}
                  </motion.div>
                )}
              </AnimatePresence>

              <motion.button whileTap={{ scale: 0.97 }} type="submit" className="btn primary block" disabled={busy === 'form'} style={{ height: 54 }}>
                {busy === 'form' ? <Spinner /> : mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link'}
              </motion.button>
              {mode === 'forgot' && (
                <button type="button" className="btn block mt" onClick={() => (setMode('signin'), setErr(null))}>
                  <Icon name="back" size={18} /> Back to sign in
                </button>
              )}
              {mode === 'signup' && (
                <p className="muted center" style={{ fontSize: 12.5, lineHeight: 1.45, margin: '12px 0 0' }}>
                  By creating an account you agree to the{' '}
                  <button type="button" className="legal-link" onClick={() => setLegal('terms')}>
                    Terms of Use
                  </button>{' '}
                  and{' '}
                  <button type="button" className="legal-link" onClick={() => setLegal('privacy')}>
                    Privacy Policy
                  </button>
                  .
                </p>
              )}
            </motion.form>
          )}
        </AnimatePresence>
      </motion.div>

      <motion.button whileTap={{ scale: 0.97 }} className="auth-guest" onClick={onGuest}>
        Continue without an account <Icon name="chev" size={16} />
      </motion.button>
      <div className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>
        <button type="button" className="legal-link" onClick={() => setLegal('privacy')}>
          Privacy Policy
        </button>{' '}
        ·{' '}
        <button type="button" className="legal-link" onClick={() => setLegal('terms')}>
          Terms of Use
        </button>
      </div>
      <Sheet open={!!legal} onClose={() => setLegal(null)} title={legal === 'terms' ? TERMS.title : PRIVACY.title} full>
        {legal && <LegalBody doc={legal === 'terms' ? TERMS : PRIVACY} />}
      </Sheet>
    </motion.div>
  )
}

function Field({ icon, children }: { icon: 'mail' | 'lock' | 'edit'; children: React.ReactNode }) {
  return (
    <div className="auth-field">
      <Icon name={icon} size={18} className="auth-field-ico" />
      {children}
    </div>
  )
}

export function Spinner({ size = 20 }: { size?: number }) {
  return <motion.span animate={{ rotate: 360 }} transition={{ duration: 0.8, repeat: Infinity, ease: 'linear' }} style={{ width: size, height: size, borderRadius: '50%', border: '2.5px solid currentColor', borderTopColor: 'transparent', display: 'inline-block' }} />
}
