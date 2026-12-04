/**
 * Ads for the free plan (after the no-ads period). Pro never sees ads.
 *
 *  - iPhone / Android: an AdMob banner above the tab bar (needs VITE_ADMOB_IOS_BANNER / VITE_ADMOB_ANDROID_BANNER).
 *    Consent (GDPR / UMP) and Apple's tracking prompt are asked first; without consent only non-personalised ads.
 *  - Website: a Google AdSense unit (needs VITE_ADSENSE_CLIENT + VITE_ADSENSE_SLOT).
 *  - Windows app, or when no ad ids are set: a small "Money Note Pro" banner of our own
 *    (AdSense is not allowed inside desktop apps).
 */
import { Capacitor } from '@capacitor/core'
import { motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import type { PlanState } from '../lib/plan'
import { hidePaidOnThisDevice } from '../lib/iap'
import { useUI } from '../store'

const env = import.meta.env as Record<string, string | undefined>
const platform = Capacitor.getPlatform()
const native = Capacitor.isNativePlatform()
const isElectron = typeof window !== 'undefined' && !!(window as unknown as { electron?: unknown }).electron
const bannerId = (platform === 'ios' ? env.VITE_ADMOB_IOS_BANNER : platform === 'android' ? env.VITE_ADMOB_ANDROID_BANNER : '')?.trim() || ''
const adsenseClient = /^ca-pub-\d{6,20}$/.test(env.VITE_ADSENSE_CLIENT?.trim() ?? '') ? env.VITE_ADSENSE_CLIENT!.trim() : ''
const adsenseSlot = /^\d{4,20}$/.test(env.VITE_ADSENSE_SLOT?.trim() ?? '') ? env.VITE_ADSENSE_SLOT!.trim() : ''

export type AdKind = 'admob' | 'adsense' | 'house'
export const adKind: AdKind = native && bannerId ? 'admob' : !native && !isElectron && adsenseClient && adsenseSlot ? 'adsense' : 'house'

// ───────── AdMob (phones) ─────────
let ready: Promise<{ npa: boolean } | null> | null = null
async function admobReady() {
  ready ??= (async () => {
    try {
      const { AdMob, AdmobConsentStatus } = await import('@capacitor-community/admob')
      await AdMob.initialize()
      if (platform === 'ios') {
        const s = await AdMob.trackingAuthorizationStatus().catch(() => null)
        if (s?.status === 'notDetermined') await AdMob.requestTrackingAuthorization().catch(() => {})
      }
      let info = await AdMob.requestConsentInfo().catch(() => null)
      if (info && info.isConsentFormAvailable && info.status === AdmobConsentStatus.REQUIRED) info = await AdMob.showConsentForm().catch(() => info)
      if (info && !info.canRequestAds) return null
      return { npa: info?.status !== AdmobConsentStatus.OBTAINED && info?.status !== AdmobConsentStatus.NOT_REQUIRED }
    } catch {
      return null
    }
  })()
  return ready
}

function AdMobBanner() {
  useEffect(() => {
    let off = false
    let shown = false
    let handles: { remove: () => Promise<void> }[] = []
    ;(async () => {
      const ok = await admobReady()
      if (!ok || off) return
      const { AdMob, BannerAdPosition, BannerAdSize, BannerAdPluginEvents } = await import('@capacitor-community/admob')
      handles = await Promise.all([
        AdMob.addListener(BannerAdPluginEvents.SizeChanged, (s: { height: number }) => document.documentElement.style.setProperty('--ad-h', `${Math.round(s.height || 0)}px`)),
        AdMob.addListener(BannerAdPluginEvents.FailedToLoad, () => document.documentElement.style.setProperty('--ad-h', '0px')),
      ])
      const bar = document.querySelector('.tabbar')?.getBoundingClientRect().height ?? 0
      await AdMob.showBanner({ adId: bannerId, adSize: BannerAdSize.ADAPTIVE_BANNER, position: BannerAdPosition.BOTTOM_CENTER, margin: Math.round(bar), npa: ok.npa }).catch(() => {})
      shown = true
      if (off) AdMob.removeBanner().catch(() => {})
    })()
    document.body.classList.add('ads-on')
    return () => {
      off = true
      document.body.classList.remove('ads-on')
      document.documentElement.style.setProperty('--ad-h', '0px')
      handles.forEach((h) => h.remove().catch(() => {}))
      if (shown) import('@capacitor-community/admob').then(({ AdMob }) => AdMob.removeBanner().catch(() => {}))
    }
  }, [])
  return null
}

// ───────── AdSense (website) ─────────
function loadAdsense() {
  if (document.querySelector('script[data-mony-adsense]')) return
  const s = document.createElement('script')
  s.async = true
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(adsenseClient)}`
  s.crossOrigin = 'anonymous'
  s.dataset.monyAdsense = '1'
  document.head.appendChild(s)
}
function AdSenseUnit() {
  const ref = useRef<HTMLModElement>(null)
  useEffect(() => {
    loadAdsense()
    try {
      const w = window as unknown as { adsbygoogle?: unknown[] }
      ;(w.adsbygoogle = w.adsbygoogle || []).push({})
    } catch {
      /* blocked by an ad blocker */
    }
  }, [])
  return (
    <div className="ad-bar ad-web" aria-label="Advertisement">
      <ins ref={ref} className="adsbygoogle" style={{ display: 'block', width: '100%', height: 60 }} data-ad-client={adsenseClient} data-ad-slot={adsenseSlot} data-ad-format="horizontal" data-full-width-responsive="true" />
    </div>
  )
}

// ───────── our own banner (Windows, or before ad ids are set) ─────────
const HOUSE = [
  { e: '👑', t: 'Go ad-free with Money Note Pro', s: 'No ads and unlimited entries' },
  { e: '♾️', t: 'Unlimited entries with Pro', s: 'Monthly or yearly, cancel any time' },
  { e: '🚫', t: 'Tired of ads?', s: 'Pro removes them everywhere' },
]
function HouseAd() {
  const { push } = useUI()
  const [i] = useState(() => Math.floor(Math.random() * HOUSE.length))
  const h = HOUSE[i]
  return (
    <motion.button className="ad-bar ad-house" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} onClick={() => push('pro')} aria-label={`${h.t}. Open Money Note Pro`}>
      <span className="ad-house-e">{h.e}</span>
      <span className="ad-house-t">
        <b>{h.t}</b>
        <span>{h.s}</span>
      </span>
      <span className="ad-house-cta">Get Pro</span>
      <span className="ad-tag">Ad</span>
    </motion.button>
  )
}

/** The ad slot shown on every screen while the plan has ads */
export function AdBar({ plan }: { plan: PlanState }) {
  // iPhone without App Store subscriptions: no "Get Pro" banners (there is nothing to buy there yet)
  const on = plan.ads && !(adKind === 'house' && hidePaidOnThisDevice())
  useEffect(() => {
    if (!on || adKind === 'admob') return
    document.body.classList.add('ads-on')
    return () => document.body.classList.remove('ads-on')
  }, [on])
  if (!on) return null
  if (adKind === 'admob') return <AdMobBanner />
  if (adKind === 'adsense') return <AdSenseUnit />
  return <HouseAd />
}
