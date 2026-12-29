import { motion } from 'framer-motion'
import { hidePaidOnThisDevice } from '../lib/iap'
import { useEffect, useRef, useState } from 'react'
import { Icon } from '../components/Icon'
import { Logo } from '../components/Logo'
import { confirmDialog, Row, Screen, Segmented, Sheet, Toggle } from '../components/ui'
import { setSetting } from '../db'
import { SyncRow } from './Profile'
import { canNativeCapture } from '../lib/nativeCapture'
import { canAutoSave, connectFolder, disconnectFolder, folderState, saveToFolder, saveToICloud, type FolderState } from '../lib/icloud'
import { cleanTransactions, exportBackup, exportCSV, importCSV, removeAllData, restoreBackup } from '../lib/data'
import { callFn, logPrivacyRequest, sendFeedback } from '../lib/cloud'
import { disablePush, enablePush, pushAvailable } from '../lib/push'
import { CloudBackup } from './Donate'
import { allCurrencies, currencyLabel } from '../lib/fx'
import { getCurrency } from '../lib/format'
import { COUNTRY_NAME, locateCurrency } from '../lib/locale'
import { setTheme, useUI, type AppData } from '../store'
import { kindPref, notifPrefs, setDailyReminder } from '../lib/notify'
import type { ThemeMode } from '../types'

// ───────── General ─────────
export function General({ d }: { d: AppData }) {
  const { toast, push } = useUI()
  const theme = (d.settings.theme as ThemeMode) || 'system'
  const cur = (d.settings.currency as string) || getCurrency()
  const capture = (d.settings.captureMode as string) || 'ask'
  const week = (d.settings.weekStart as number) ?? 1
  return (
    <Screen title="Appearance & General" back pushed>
      <div className="section-title sm">Appearance</div>
      <div className="card">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12 }}>
          {(['system', 'light', 'dark'] as ThemeMode[]).map((m) => (
            <motion.button key={m} whileTap={{ scale: 0.95 }} onClick={() => setTheme(m)} className="vstack" style={{ alignItems: 'center', gap: 8 }}>
              <ThemePreview mode={m} on={theme === m} />
              <span style={{ fontWeight: 600, fontSize: 14, color: theme === m ? 'var(--accent)' : 'var(--text-2)' }}>{m === 'system' ? 'Automatic' : m[0].toUpperCase() + m.slice(1)}</span>
            </motion.button>
          ))}
        </div>
      </div>
      <p className="note">Automatic follows your device — light by day, dark at night.</p>

      <div className="section-title sm">Color theme</div>
      <div className="card">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(92px, 1fr))', gap: 12 }}>
          {PALETTES.map((p) => {
            const on = ((d.settings.palette as string) || 'sunset') === p.id
            return (
              <motion.button
                key={p.id}
                whileTap={{ scale: 0.93 }}
                onClick={() => {
                  if (p.pro && !d.settings.pro) {
                    if (hidePaidOnThisDevice()) return toast('This theme comes with Pro, which is not available in this app yet', '👑')
                    toast('Pro theme · donate any amount to unlock for life', '👑')
                    return push('donate')
                  }
                  setSetting('palette', p.id)
                }}
                className="vstack"
                style={{ alignItems: 'center', gap: 8, position: 'relative' }}
              >
                {p.pro && <span className="pro-mark" aria-label="Pro">{d.settings.pro ? '👑' : '🔒'}</span>}
                <span
                  style={{
                    width: 64,
                    height: 64,
                    borderRadius: 20,
                    background: `radial-gradient(circle at 25% 25%, ${p.c[0]} 0 30%, transparent 55%), radial-gradient(circle at 80% 30%, ${p.c[1]} 0 25%, transparent 55%), radial-gradient(circle at 70% 80%, ${p.c[2]} 0 28%, transparent 60%), radial-gradient(circle at 20% 85%, ${p.c[3]} 0 25%, transparent 55%), var(--card-2)`,
                    outline: on ? '3px solid var(--accent)' : '1px solid var(--sep)',
                    outlineOffset: on ? 3 : 0,
                    display: 'grid',
                    placeItems: 'center',
                    transition: 'outline .2s',
                  }}
                >
                  {on && (
                    <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} style={{ width: 26, height: 26, borderRadius: '50%', background: 'rgba(0,0,0,.45)', color: '#fff', display: 'grid', placeItems: 'center' }}>
                      <Icon name="check" size={16} stroke={3} />
                    </motion.span>
                  )}
                </span>
                <span style={{ fontSize: 13.5, fontWeight: 600, color: on ? 'var(--text)' : 'var(--text-2)' }}>{p.name}</span>
              </motion.button>
            )
          })}
        </div>
      </div>

      <div className="section-title sm">Appearance style</div>
      <div className="card">
        <ChoiceCards
          value={(d.settings.uiStyle as string) || 'glass'}
          onChange={(v) => setSetting('uiStyle', v)}
          options={[
            { v: 'glass', label: 'Glass', hint: 'Frosted, glowing', preview: <StylePreview kind="glass" /> },
            { v: 'solid', label: 'Solid', hint: 'Clean, opaque', preview: <StylePreview kind="solid" /> },
            { v: 'minimal', label: 'Minimal', hint: 'Flat, lines only', preview: <StylePreview kind="minimal" /> },
          ]}
        />
      </div>

      <div className="section-title sm">Icon style</div>
      <div className="card">
        <ChoiceCards
          value={(d.settings.iconStyle as string) || 'badge'}
          onChange={(v) => setSetting('iconStyle', v)}
          options={[
            { v: 'emoji', label: 'Colorful', hint: 'Classic emoji', preview: <IconPreview kind="emoji" /> },
            { v: 'badge', label: 'Badges', hint: 'Tinted tiles', preview: <IconPreview kind="badge" /> },
            { v: 'mono', label: 'Monochrome', hint: 'Calm & subtle', preview: <IconPreview kind="mono" /> },
          ]}
        />
      </div>

      <div className="section-title sm">Display</div>
      <div className="list">
        <div className="row">
          <div className="main">
            <div className="title">Text size</div>
          </div>
          <div style={{ width: 210 }}>
            <Segmented
              value={(d.settings.textSize as string) || 'small'}
              onChange={(v) => setSetting('textSize', v)}
              options={[
                { value: 'small', label: 'A-' },
                { value: 'default', label: 'A' },
                { value: 'large', label: 'A+' },
              ]}
            />
          </div>
        </div>
        <div className="row">
          <div className="main">
            <div className="title">Reduce animations</div>
            <div className="sub">Calmer screen, saves battery</div>
          </div>
          <Toggle on={!!d.settings.reduceMotion} onChange={(v) => setSetting('reduceMotion', v)} />
        </div>
      </div>

      <div className="section-title sm">Money</div>
      <div className="list">
        <div className="row">
          <span className="ico-box" style={{ background: '#30D158' }}>
            <Icon name="globe" />
          </span>
          <div className="main">
            <div className="title">Main currency</div>
            <button
              className="sub"
              style={{ color: 'var(--accent)', fontWeight: 600 }}
              onClick={async () => {
                const r = await locateCurrency()
                if (r.country) await setSetting('country', r.country)
                await setSetting('currency', r.currency)
                toast(`${r.ok ? '📍' : '🌐'} ${r.country ? COUNTRY_NAME[r.country] ?? r.country : 'Your region'} · ${r.currency}`, '💱')
              }}
            >
              Use my location
            </button>
          </div>
          <select className="input" style={{ width: 110, height: 38 }} value={cur} onChange={(e) => setSetting('currency', e.target.value)}>
            {allCurrencies().map((c) => (
              <option key={c} value={c}>
                {currencyLabel(c)}
              </option>
            ))}
          </select>
        </div>
        <div className="row">
          <span className="ico-box" style={{ background: '#5E5CE6' }}>
            <Icon name="calendar" />
          </span>
          <div className="main">
            <div className="title">Week starts on</div>
          </div>
          <select className="input" style={{ width: 130, height: 38 }} value={week} onChange={(e) => setSetting('weekStart', Number(e.target.value))}>
            <option value={1}>Monday</option>
            <option value={0}>Sunday</option>
            <option value={6}>Saturday</option>
          </select>
        </div>
      </div>
      <p className="note">Foreign-currency transactions are converted to your main currency with live rates; the original amount is kept.</p>

      <div className="section-title sm">Smart capture</div>
      <div className="card">
        <Segmented
          value={capture}
          onChange={(v) => setSetting('captureMode', v)}
          options={[
            { value: 'ask', label: 'Ask me every time' },
            { value: 'auto', label: 'Auto-record known' },
          ]}
        />
        <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.45, margin: '12px 2px 0' }}>
          {capture === 'ask'
            ? 'Every detected bank message waits in your Inbox until you choose a category. Most accurate.'
            : 'Merchants you have categorized before are recorded instantly. New ones still ask you.'}
        </p>
      </div>
    </Screen>
  )
}

const PALETTES = [
  { id: 'sunset', name: 'Sunset', c: ['#0A84FF', '#FF2D55', '#FF9F0A', '#FFD60A'] },
  { id: 'ocean', name: 'Ocean', c: ['#0A84FF', '#64D2FF', '#5E5CE6', '#30B0C7'] },
  { id: 'aurora', name: 'Aurora', c: ['#0A84FF', '#BF5AF2', '#5E5CE6', '#30D158'] },
  { id: 'forest', name: 'Forest', c: ['#0A84FF', '#30D158', '#A2D729', '#FFD60A'] },
  { id: 'candy', name: 'Candy', c: ['#0A84FF', '#FF6BD5', '#A78BFA', '#7DD3FC'] },
  { id: 'azure', name: 'Azure', c: ['#003366', '#00509E', '#007ACC', '#66A3FF'] },
  { id: 'pure', name: 'Pure Blue', c: ['#007ACC', '#00509E', '#66A3FF', '#CCE0FF'] },
  { id: 'mono', name: 'Mono', c: ['#8E8E93', '#636366', '#AEAEB2', '#48484A'] },
  // Pro (unlocked for life with any donation)
  { id: 'royal', name: 'Royal', c: ['#5E2BFF', '#C9A227', '#8E44FF', '#FFD86B'], pro: true },
  { id: 'lagoon', name: 'Lagoon', c: ['#00B4D8', '#2EE6A6', '#0077B6', '#90F1EF'], pro: true },
  { id: 'ember', name: 'Ember', c: ['#FF4D2E', '#FFB020', '#C2185B', '#FF7A59'], pro: true },
]

function ChoiceCards({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: { v: string; label: string; hint: string; preview: React.ReactNode }[] }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
      {options.map((o) => {
        const on = o.v === value
        return (
          <motion.button
            key={o.v}
            whileTap={{ scale: 0.95 }}
            onClick={() => onChange(o.v)}
            style={{
              borderRadius: 18,
              padding: 10,
              background: on ? 'color-mix(in srgb, var(--accent) 14%, transparent)' : 'var(--card-2)',
              outline: on ? '2px solid var(--accent)' : '2px solid transparent',
              transition: 'background .2s, outline-color .2s',
              textAlign: 'center',
            }}
          >
            {o.preview}
            <div style={{ fontWeight: 700, fontSize: 14, marginTop: 8 }}>{o.label}</div>
            <div className="muted" style={{ fontSize: 11.5 }}>
              {o.hint}
            </div>
          </motion.button>
        )
      })}
    </div>
  )
}

function StylePreview({ kind }: { kind: 'glass' | 'solid' | 'minimal' }) {
  return (
    <div
      style={{
        height: 62,
        borderRadius: 12,
        position: 'relative',
        overflow: 'hidden',
        background: kind === 'minimal' ? 'var(--bg)' : 'radial-gradient(circle at 20% 30%, #ff2d55aa, transparent 50%), radial-gradient(circle at 80% 70%, #0a84ffaa, transparent 50%), var(--bg)',
        border: kind === 'minimal' ? '1px solid var(--sep)' : 'none',
      }}
    >
      <div
        style={{
          position: 'absolute',
          inset: '14px 10px',
          borderRadius: 10,
          background: kind === 'glass' ? 'color-mix(in srgb, var(--card) 45%, transparent)' : kind === 'solid' ? 'var(--card)' : 'transparent',
          backdropFilter: kind === 'glass' ? 'blur(8px)' : undefined,
          border: kind === 'minimal' ? '1px solid var(--sep)' : '1px solid var(--glass-border)',
        }}
      />
    </div>
  )
}

function IconPreview({ kind }: { kind: 'emoji' | 'badge' | 'mono' }) {
  const em = ['🍟', '🚌', '💡']
  return (
    <div className="hstack" style={{ justifyContent: 'center', gap: 4, height: 62 }}>
      {em.map((e, i) => (
        <span
          key={e}
          style={{
            fontSize: kind === 'badge' ? 17 : 22,
            width: 30,
            height: 30,
            borderRadius: 9,
            display: 'grid',
            placeItems: 'center',
            background: kind === 'badge' ? ['#ff453a33', '#ff9f0a33', '#ffd60a33'][i] : 'transparent',
            filter: kind === 'mono' ? 'grayscale(1) contrast(1.15)' : undefined,
          }}
        >
          {e}
        </span>
      ))}
    </div>
  )
}

function ThemePreview({ mode, on }: { mode: ThemeMode; on: boolean }) {
  const half = (dark: boolean) => (
    <div style={{ flex: 1, background: dark ? '#000' : '#f2f2f7', padding: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
      <i style={{ height: 8, width: '70%', borderRadius: 3, background: dark ? '#2c2c2e' : '#fff' }} />
      <i style={{ height: 14, borderRadius: 4, background: dark ? '#1c1c1e' : '#fff' }} />
      <i style={{ height: 14, borderRadius: 4, background: dark ? '#1c1c1e' : '#fff' }} />
      <i style={{ height: 6, width: '50%', borderRadius: 3, background: '#30d158' }} />
    </div>
  )
  return (
    <div
      style={{
        width: '100%',
        maxWidth: 110,
        aspectRatio: '0.8',
        borderRadius: 16,
        overflow: 'hidden',
        display: 'flex',
        outline: on ? '3px solid var(--accent)' : '1px solid var(--sep)',
        outlineOffset: on ? 2 : 0,
        transition: 'outline .2s',
      }}
    >
      {mode === 'system' ? (
        <>
          {half(false)}
          {half(true)}
        </>
      ) : (
        half(mode === 'dark')
      )}
    </div>
  )
}

// ───────── Notifications ─────────
export function Notifications({ d }: { d: AppData }) {
  const { toast, push } = useUI()
  const [perm, setPerm] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'denied')
  const [pushOn, setPushOn] = useState(() => !!localStorage.getItem('push-token'))
  const ask = async () => {
    if (typeof Notification === 'undefined') return toast('Notifications not supported here', '⚠️')
    const p = await Notification.requestPermission()
    setPerm(p)
    if (p === 'granted') toast('Notifications on', '🔔')
  }
  const s = d.settings
  return (
    <Screen title="Notifications" back pushed>
      {perm !== 'granted' && (
        <div className="card glassy mb hstack" style={{ gap: 14 }}>
          <span style={{ fontSize: 34 }}>🔔</span>
          <div className="grow">
            <div style={{ fontWeight: 650 }}>Allow notifications</div>
            <div className="muted" style={{ fontSize: 14 }}>
              {perm === 'denied' ? 'Blocked — enable them in your browser/device settings.' : 'Get renewal alerts and reminders.'}
            </div>
          </div>
          {perm !== 'denied' && (
            <button className="btn primary sm" onClick={ask}>
              Allow
            </button>
          )}
        </div>
      )}
      <div className="list mb">
        <div className="row">
          <span className="ico-box" style={{ background: '#FF9F0A' }}>
            <Icon name="sparkle" />
          </span>
          <div className="main">
            <div className="title">Automatic reminders</div>
            <div className="sub">Bills, budgets, friends, weekly summary · made on your device</div>
          </div>
          <Toggle on={s.autoNotices !== false} onChange={(v) => setSetting('autoNotices', v)} />
        </div>
        <Row icon="bell" color="#0A84FF" title="Open notification center" chevron onClick={() => push('alerts')} />
      </div>
      <div className="list mb">
        <div className="row">
          <span className="ico-box" style={{ background: '#FF453A' }}>
            <Icon name="bell" />
          </span>
          <div className="main">
            <div className="title">News & tips from Money Note</div>
            <div className="sub">{pushAvailable ? 'Push notifications, even when the app is closed' : 'Available once online accounts are connected'}</div>
          </div>
          <Toggle
            on={pushOn}
            onChange={async (v) => {
              try {
                if (v) {
                  if (await enablePush((t, b) => toast(`${t}: ${b}`, '🔔'))) setPushOn(true)
                } else {
                  await disablePush()
                  setPushOn(false)
                }
              } catch (e) {
                toast((e as Error).message, '⚠️')
              }
            }}
          />
        </div>
      </div>
      <div className="list">
        <div className="row">
          <div className="main">
            <div className="title">📳 Vibration</div>
            <div className="sub">A light tick on the keypad and a buzz when an entry is saved</div>
          </div>
          <Toggle on={s.haptics !== false} onChange={(v) => setSetting('haptics', v)} />
        </div>
        <div className="row">
          <div className="main">
            <div className="title">Daily reminder</div>
            <div className="sub">“Have you entered your spendings?”</div>
          </div>
          <Toggle on={kindPref(notifPrefs(s), 'daily').on} onChange={(v) => setDailyReminder(s, { on: v })} />
        </div>
        {kindPref(notifPrefs(s), 'daily').on && (
          <div className="row">
            <div className="main">
              <div className="title">Time</div>
            </div>
            <input className="input" type="time" style={{ width: 130, height: 38 }} value={notifPrefs(s).dailyAt} onChange={(e) => e.target.value && setDailyReminder(s, { at: e.target.value })} />
          </div>
        )}
        <div className="row">
          <div className="main">
            <div className="title">Subscription renewals</div>
            <div className="sub">24 hours before a recurring charge</div>
          </div>
          <Toggle on={s.notifyRenewals !== false} onChange={(v) => setSetting('notifyRenewals', v)} />
        </div>
        <div className="row">
          <div className="main">
            <div className="title">Budget warnings</div>
            <div className="sub">When a budget reaches 80% and 100%</div>
          </div>
          <Toggle on={s.notifyBudgets !== false} onChange={(v) => setSetting('notifyBudgets', v)} />
        </div>
        <div className="row">
          <div className="main">
            <div className="title">New captured transactions</div>
          </div>
          <Toggle on={s.notifyCapture !== false} onChange={(v) => setSetting('notifyCapture', v)} />
        </div>
      </div>
      <p className="note">On the web, reminders appear while Money Note is open or installed. The phone and desktop apps deliver them in the background.</p>
    </Screen>
  )
}

// ───────── Data ─────────
export function DataScreen({ d }: { d: AppData }) {
  const { toast } = useUI()
  const file = useRef<HTMLInputElement>(null)
  const [photos, setPhotos] = useState(false)
  const last = d.settings.lastBackup as number | undefined
  return (
    <Screen title="Data" back pushed>
      <div className="list">
        <Row icon="globe" color="#64D2FF" title="Stored on this device" sub="Private & works offline" />
        {(d.settings.session as { mode?: string } | null)?.mode === 'account' ? <SyncRow /> : <Row icon="repeat" color="#8E8E93" title="Sync across devices" sub="Sign in (More → Profile) to keep your phone, computer and browser in sync" />}
      </div>

      <CloudBackup d={d} />

      <div className="section-title sm">Backup file</div>
      <div className="list">
        <Row
          icon="download"
          color="#0A84FF"
          title="Save backup"
          sub={last ? `Last: ${new Date(last).toLocaleString()}` : 'Never backed up'}
          onClick={async () => {
            await exportBackup(photos)
            toast('Backup downloaded', '💾')
          }}
        />
        <Row icon="upload" color="#5E5CE6" title="Restore backup" sub="Replaces current data" onClick={() => file.current?.click()} />
        <div className="row">
          <div className="main">
            <div className="title">Include attachments</div>
            <div className="sub">Photos and PDFs you attached · bigger file</div>
          </div>
          <Toggle on={photos} onChange={setPhotos} />
        </div>
      </div>
      <input
        ref={file}
        hidden
        type="file"
        accept="application/json,.json"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          if (!(await confirmDialog({ title: 'Restore backup?', text: 'All current data will be replaced by the backup.', ok: 'Restore', danger: true }))) return
          try {
            await restoreBackup(f)
            toast('Backup restored', '✅')
          } catch (err) {
            toast((err as Error).message, '⚠️')
          }
        }}
      />

      <ICloudDrive photos={photos} onRestore={() => file.current?.click()} />

      <div className="section-title sm">Reset</div>
      <div className="list">
        <Row
          icon="sparkle"
          color="#30D158"
          title="Clean"
          sub="Delete all transactions, keep accounts & categories"
          onClick={async () => {
            if (await confirmDialog({ title: 'Delete all transactions?', text: `${d.txs.length} transactions will be removed. Accounts, categories, budgets and goals stay.`, ok: 'Clean', danger: true })) {
              await cleanTransactions()
              toast('All transactions removed', '🧹')
            }
          }}
        />
        <Row
          icon="trash"
          color="#FF453A"
          title="Remove all user data"
          danger
          onClick={async () => {
            if (await confirmDialog({ title: 'Erase everything?', text: 'All accounts, transactions, categories and settings will be permanently deleted. Save a backup first!', ok: 'Erase', danger: true })) await removeAllData()
          }}
        />
      </div>
    </Screen>
  )
}

// ───────── Privacy ─────────
// PIN lock: PBKDF2 (200k rounds) with a random salt — slow to brute-force even with device access
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
async function pbkdf2(pin: string, salt: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits'])
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 200_000, hash: 'SHA-256' }, k, 256))
}
export interface StoredPin {
  v: 2
  hash: string
  salt: string
}
export async function makePin(pin: string): Promise<StoredPin> {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)).buffer)
  return { v: 2, hash: await pbkdf2(pin, salt), salt }
}
export async function checkPin(pin: string, stored: StoredPin | string): Promise<boolean> {
  if (typeof stored === 'string') {
    // legacy v1 (sha-256) — still accepted once, then upgraded
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('mony:' + pin))
    if (hex(b) !== stored) return false
    await setSetting('pin', await makePin(pin))
    return true
  }
  return (await pbkdf2(pin, stored.salt)) === stored.hash
}

export function Privacy({ d }: { d: AppData }) {
  const { privacy, togglePrivacy, toast } = useUI()
  const [pinOpen, setPinOpen] = useState(false)
  const [pin, setPin] = useState('')
  const hasPin = !!d.settings.pin
  return (
    <Screen title="Privacy" back pushed>
      <div className="list">
        <div className="row">
          <span className="ico-box" style={{ background: '#FF9500' }}>
            <Icon name="eyeOff" />
          </span>
          <div className="main">
            <div className="title">Blur amounts now</div>
            <div className="sub">Same as the 👁 button</div>
          </div>
          <Toggle on={privacy} onChange={togglePrivacy} />
        </div>
        <div className="row">
          <span className="ico-box" style={{ background: '#5E5CE6' }}>
            <Icon name="phone" />
          </span>
          <div className="main">
            <div className="title">Shake phone to blur</div>
          </div>
          <Toggle
            on={d.settings.shakeBlur !== false}
            onChange={async (v) => {
              const DM = (window as unknown as { DeviceMotionEvent?: { requestPermission?: () => Promise<string> } }).DeviceMotionEvent
              if (v && DM?.requestPermission) await DM.requestPermission().catch(() => {})
              setSetting('shakeBlur', v)
            }}
          />
        </div>
        <div className="row">
          <span className="ico-box" style={{ background: '#8E8E93' }}>
            <Icon name="eye" />
          </span>
          <div className="main">
            <div className="title">Start with amounts blurred</div>
          </div>
          <Toggle on={!!d.settings.blurOnStart} onChange={(v) => setSetting('blurOnStart', v)} />
        </div>
        <div className="row">
          <span className="ico-box" style={{ background: '#5E5CE6' }}>
            <Icon name="budgets" />
          </span>
          <div className="main">
            <div className="title">Hide amounts on home-screen widgets</div>
            <div className="sub">Widgets show •••• instead of money</div>
          </div>
          <Toggle on={!!d.settings.widgetHide} onChange={(v) => setSetting('widgetHide', v)} />
        </div>
        {canNativeCapture() && (
          <div className="row">
            <span className="ico-box" style={{ background: '#FF453A' }}>
              <Icon name="eyeOff" />
            </span>
            <div className="main">
              <div className="title">Block screenshots</div>
              <div className="sub">Also hides Money Note in the recent-apps preview</div>
            </div>
            <Toggle on={!!d.settings.secureScreen} onChange={(v) => setSetting('secureScreen', v)} />
          </div>
        )}
      </div>

      <div className="section-title sm">App lock</div>
      <div className="list">
        <Row icon="lock" color="#30D158" title={hasPin ? 'Change PIN' : 'Set a PIN'} sub="Ask for a 4-digit PIN when opening the app" chevron onClick={() => (setPin(''), setPinOpen(true))} />
        {hasPin && (
          <Row
            icon="trash"
            color="#FF453A"
            title="Remove PIN"
            danger
            onClick={async () => {
              await setSetting('pin', null)
              toast('App lock removed', '🔓')
            }}
          />
        )}
      </div>
      <p className="note">The phone apps can use Face ID / fingerprint instead of a PIN.</p>

      <div className="section-title sm">Your data & rights</div>
      <div className="list">
        <Row
          icon="download"
          color="#0A84FF"
          title="Download all my data"
          sub="A complete copy (JSON) of everything you've recorded"
          onClick={async () => {
            await exportBackup(true)
            logPrivacyRequest('export')
            toast('Your data was downloaded', '📦')
          }}
        />
        {(d.settings.session as { mode?: string } | null)?.mode === 'account' && (
          <Row
            icon="trash"
            color="#FF453A"
            title="Delete my account"
            sub="Removes your online account, cloud backup and push tokens"
            danger
            onClick={async () => {
              if (!(await confirmDialog({ title: 'Delete your account?', text: 'Your online account, encrypted cloud backup and profile are permanently deleted. This cannot be undone.', ok: 'Delete account', danger: true }))) return
              try {
                await callFn('deleteMyData')
                await disablePush()
                await setSetting('session', null)
                await setSetting('profile', {})
                if (await confirmDialog({ title: 'Also erase this device?', text: 'Remove all transactions and settings stored on this device too?', ok: 'Erase device', danger: true })) await removeAllData()
                else toast('Account deleted. Data on this device was kept.', '✅')
              } catch (e) {
                toast((e as Error).message, '⚠️')
              }
            }}
          />
        )}
      </div>
      <p className="note">You can download or delete your data at any time. We never sell your data, and your transactions are never visible to our team.</p>

      <Sheet open={pinOpen} onClose={() => setPinOpen(false)} title="New PIN">
        <input
          autoFocus
          className="input num center"
          inputMode="numeric"
          maxLength={4}
          type="password"
          style={{ fontSize: 32, letterSpacing: '0.6em', height: 64 }}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
        />
        <button
          className="btn primary block mt"
          disabled={pin.length !== 4}
          onClick={async () => {
            await setSetting('pin', await makePin(pin))
            setPinOpen(false)
            toast('App lock on', '🔒')
          }}
        >
          Save PIN
        </button>
      </Sheet>
    </Screen>
  )
}

// ───────── Import & Export ─────────
/** iCloud Drive: save / keep a backup there, restore from it */
function ICloudDrive({ photos, onRestore }: { photos: boolean; onRestore: () => void }) {
  const { toast } = useUI()
  const [st, setSt] = useState<FolderState>({ connected: false })
  const refresh = () => void folderState().then(setSt)
  useEffect(refresh, [])
  return (
    <>
      <div className="section-title sm">iCloud Drive</div>
      <div className="list">
        <Row
          emoji="☁️"
          color="#0A84FF"
          title="Save to iCloud Drive"
          sub={canAutoSave() ? 'Choose your iCloud Drive folder in the window' : 'Tap "Save to Files", then iCloud Drive'}
          onClick={async () => {
            try {
              const r = await saveToICloud(photos)
              if (r !== 'cancelled') toast(r === 'downloaded' ? 'Backup downloaded — move it to iCloud Drive' : 'Backup saved', '☁️')
            } catch (e) {
              toast((e as Error).message, '⚠️')
            }
          }}
        />
        {canAutoSave() &&
          (st.connected ? (
            <Row
              icon="repeat"
              color={st.needsTap ? '#FF9F0A' : '#30D158'}
              title={st.needsTap ? 'Tap to reconnect iCloud Drive' : 'Auto-save is on'}
              sub={`Folder: ${st.name}${st.at ? ' · saved ' + new Date(st.at).toLocaleString() : ''}`}
              end={
                <button
                  className="muted"
                  style={{ fontSize: 13 }}
                  onClick={async (e) => {
                    e.stopPropagation()
                    await disconnectFolder()
                    refresh()
                    toast('Auto-save turned off', '☁️')
                  }}
                >
                  Turn off
                </button>
              }
              onClick={async () => {
                const ok = await saveToFolder(true).catch(() => false)
                refresh()
                toast(ok ? 'Saved to iCloud Drive' : 'Allow access to the folder to keep saving', ok ? '☁️' : '⚠️')
              }}
            />
          ) : (
            <Row
              icon="repeat"
              color="#5E5CE6"
              title="Auto-save to iCloud Drive"
              sub="Pick your iCloud Drive folder once — the backup keeps itself up to date"
              chevron
              onClick={async () => {
                try {
                  const name = await connectFolder()
                  refresh()
                  toast(`Connected to ${name}`, '☁️')
                } catch (e) {
                  if ((e as Error).name !== 'AbortError') toast((e as Error).message, '⚠️')
                }
              }}
            />
          ))}
        <Row icon="upload" color="#64D2FF" title="Restore from iCloud Drive" sub="Pick “Money Note backup.json” · replaces current data" onClick={onRestore} />
      </div>
      <p className="note">
        {canAutoSave()
          ? 'On Windows, install iCloud for Windows and choose the “iCloud Drive” folder. Works the same with OneDrive, Google Drive or Dropbox folders.'
          : 'On iPhone and iPad the backup goes to the Files app → iCloud Drive. To restore, pick it from iCloud Drive in the file list.'}
      </p>
    </>
  )
}

export function ImportExport() {
  const { toast } = useUI()
  const csv = useRef<HTMLInputElement>(null)
  return (
    <Screen title="Import & Export" back pushed>
      <div className="section-title sm">Export</div>
      <div className="list">
        <Row
          icon="file"
          color="#30D158"
          title="Export to CSV / Excel"
          sub="All transactions, opens in Excel or Google Sheets"
          onClick={async () => (await exportCSV(), toast('CSV downloaded', '📄'))}
        />
        <Row icon="download" color="#0A84FF" title="Full backup (JSON)" onClick={async () => (await exportBackup(), toast('Backup downloaded', '💾'))} />
      </div>
      <div className="section-title sm">Import</div>
      <div className="list">
        <Row icon="upload" color="#5E5CE6" title="Import CSV / bank statement" sub="Needs Date + Amount (or Debit/Credit) columns" onClick={() => csv.current?.click()} />
      </div>
      <p className="note">Most banks let you download a statement as CSV. Columns are detected automatically — Date, Amount / Debit / Credit, Description, Category, Account.</p>
      <input
        ref={csv}
        hidden
        type="file"
        accept=".csv,text/csv"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          try {
            const n = await importCSV(f)
            toast(`Imported ${n} transactions`, '✅')
          } catch (err) {
            toast((err as Error).message, '⚠️')
          }
        }}
      />
    </Screen>
  )
}

export function Support({ d }: { d: AppData }) {
  const { toast, pop } = useUI()
  const [kind, setKind] = useState<'bug' | 'idea' | 'question' | 'other'>('idea')
  const [msg, setMsg] = useState('')
  const [rating, setRating] = useState(0)
  const [busy, setBusy] = useState(false)
  const isAccount = (d.settings.session as { mode?: string } | null)?.mode === 'account'
  return (
    <Screen title="Support & Feedback" back pushed>
      <div className="card">
        <div className="muted" style={{ fontSize: 14, marginBottom: 10 }}>
          How do you like Money Note?
        </div>
        <div className="hstack" style={{ gap: 6, marginBottom: 16 }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <motion.button key={n} whileTap={{ scale: 0.8 }} animate={{ scale: n <= rating ? 1.1 : 1 }} onClick={() => setRating(n)} style={{ fontSize: 32, filter: n <= rating ? 'none' : 'grayscale(1) opacity(.4)' }} aria-label={`${n} stars`}>
              ⭐
            </motion.button>
          ))}
        </div>
        <div className="chips mb">
          {(
            [
              ['idea', '💡 Idea'],
              ['bug', '🐞 Problem'],
              ['question', '❓ Question'],
              ['other', '💬 Other'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} className={`chip${kind === k ? ' on' : ''}`} onClick={() => setKind(k)}>
              {l}
            </button>
          ))}
        </div>
        <textarea className="input" rows={5} placeholder="Tell us what's on your mind…" value={msg} onChange={(e) => setMsg(e.target.value)} />
        <button
          className="btn primary block mt"
          disabled={busy || msg.trim().length < 5}
          onClick={async () => {
            setBusy(true)
            try {
              await sendFeedback(kind, msg.trim(), rating || undefined)
              toast('Thanks! We got your message', '💌')
              pop()
            } catch (e) {
              toast((e as Error).message, '⚠️')
            } finally {
              setBusy(false)
            }
          }}
        >
          Send
        </button>
      </div>
      {!isAccount && <p className="note">Sign in to an account (More → Profile) so our team can reply to you.</p>}
    </Screen>
  )
}

export function About() {
  return (
    <Screen title="About" back pushed>
      <div className="card center" style={{ padding: 32 }}>
        <div style={{ margin: '0 auto 14px', width: 84 }}>
          <Logo size={84} animated />
        </div>
        <div style={{ fontSize: 26, fontWeight: 800 }}>Money Note</div>
        <div className="muted">Version 1.0.0</div>
        <p className="muted" style={{ lineHeight: 1.55, maxWidth: 420, margin: '14px auto 0' }}>
          Track every moment of your money — cash, bank, cards, savings. Private, offline-first and fast on every device.
        </p>
      </div>
    </Screen>
  )
}
