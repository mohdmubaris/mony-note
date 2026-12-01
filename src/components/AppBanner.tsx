import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { platform } from '../lib/cloud'
import { safeUrl } from '../lib/donate'
import { Icon } from './Icon'
import { Logo } from './Logo'

const HIDE_KEY = 'app-banner-hide'
const SCHEME = 'monynote://open'
const ANDROID_ID = 'com.monynote.app'

/**
 * On a phone's web browser: recommend the real app (App Store / Google Play link set in
 * Admin → App links). If the app is already installed, offer to open it instead.
 * Never shown inside the apps themselves, and hidden for 14 days after "Not now".
 */
export function AppBanner({ stores }: { stores?: { ios?: string; android?: string } | null }) {
  const p = platform()
  const os = p === 'ios-web' ? 'ios' : p === 'android-web' ? 'android' : null
  const link = os ? safeUrl(stores?.[os]) : null
  const [installed, setInstalled] = useState(false)
  const [show, setShow] = useState(false)

  useEffect(() => {
    if (!os || !link) return
    if (Number(localStorage.getItem(HIDE_KEY) ?? 0) > Date.now()) return
    // Android Chrome can tell us if the Play Store app is installed (manifest related_applications)
    const nav = navigator as unknown as { getInstalledRelatedApps?: () => Promise<{ id?: string }[]> }
    nav.getInstalledRelatedApps?.().then((apps) => setInstalled(apps.some((a) => a.id === ANDROID_ID))).catch(() => {})
    const t = setTimeout(() => setShow(true), 2500) // after the app has settled, never during start-up
    return () => clearTimeout(t)
  }, [os, link])

  if (!os || !link) return null
  const hide = () => {
    localStorage.setItem(HIDE_KEY, String(Date.now() + 14 * 86400000))
    setShow(false)
  }
  /** try the installed app first; if nothing opens, go to the store */
  const openApp = () => {
    if (os === 'android') {
      location.href = `intent://open#Intent;scheme=monynote;package=${ANDROID_ID};S.browser_fallback_url=${encodeURIComponent(link)};end`
      return
    }
    const started = Date.now()
    location.href = SCHEME
    setTimeout(() => {
      if (document.visibilityState === 'visible' && Date.now() - started < 2500) location.href = link
    }, 1400)
  }

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="app-banner glass"
          role="dialog"
          aria-label="Get the Money Note app"
          initial={{ y: -90, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -90, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 420, damping: 36 }}
        >
          <Logo size={42} />
          <div className="grow" style={{ minWidth: 0 }}>
            <b>{installed ? 'Open in the Money Note app' : 'Money Note is better in the app'}</b>
            <span>{installed ? 'You already have it installed' : os === 'ios' ? 'Faster, widgets, Face ID · App Store' : 'Faster, widgets, auto bank SMS · Google Play'}</span>
          </div>
          {installed || os === 'ios' ? (
            <button className="btn primary sm" onClick={openApp}>
              Open
            </button>
          ) : null}
          {!installed && (
            <a className={`btn sm${os === 'ios' ? '' : ' primary'}`} href={link} target="_blank" rel="noopener noreferrer">
              Get
            </a>
          )}
          <button className="app-banner-x" aria-label="Not now" onClick={hide}>
            <Icon name="close" size={16} />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
