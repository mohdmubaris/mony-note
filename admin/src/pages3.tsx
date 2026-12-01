import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { Icon } from '../../src/components/Icon'
import { confirmDialog, Skel, Toggle } from '../../src/components/ui'
import type { AdminNotice, AppConfig, InvestTip, Source } from './api'

const HTTPS = /^https:\/\/[^\s]+\.[^\s]+$/
const okUrl = (u?: string) => !u || HTTPS.test(u)

function useFlash() {
  const [s, setS] = useState<string | null>(null)
  return {
    node: (
      <AnimatePresence>
        {s && (
          <motion.div className="toast glass" style={{ position: 'fixed', right: 24, bottom: 24, zIndex: 300 }} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            {s}
          </motion.div>
        )}
      </AnimatePresence>
    ),
    flash: (t: string) => (setS(t), setTimeout(() => setS(null), 2400)),
  }
}

// ───────────────────────── In-app notifications (free, no server code) ─────────────────────────
export function InAppNotices({ src }: { src: Source }) {
  const [list, setList] = useState<AdminNotice[] | null>(null)
  const [n, setN] = useState({ title: '', body: '', icon: '📣', url: '' })
  const [busy, setBusy] = useState(false)
  const { node, flash } = useFlash()
  const load = () => src.notices().then(setList).catch((e) => flash('⚠️ ' + (e as Error).message))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => void load(), [])
  const post = async () => {
    if (!okUrl(n.url)) return flash('⚠️ The link must start with https://')
    if (!(await confirmDialog({ title: 'Post to every app?', text: `“${n.title}” appears in everyone's notification center the next time they open Money Note.`, ok: 'Post' }))) return
    setBusy(true)
    try {
      await src.postNotice(n)
      setN({ title: '', body: '', icon: '📣', url: '' })
      flash('✅ Posted. Apps pick it up on next open')
      load()
    } catch (e) {
      flash('⚠️ ' + (e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <div className="card">
        <b>🔔 In-app notification</b>
        <p className="muted" style={{ fontSize: 13.5, margin: '4px 0 12px', lineHeight: 1.5 }}>
          Shows in every user's notification center (bell icon) and as a phone notification if they allowed it. Works on the free plan.
        </p>
        <div className="hstack" style={{ gap: 8 }}>
          <div className="field" style={{ width: 80 }}>
            <label>Icon</label>
            <input className="input" maxLength={4} value={n.icon} onChange={(e) => setN({ ...n, icon: e.target.value })} style={{ textAlign: 'center', fontSize: 22 }} />
          </div>
          <div className="field grow">
            <label>Title</label>
            <input className="input" maxLength={80} value={n.title} onChange={(e) => setN({ ...n, title: e.target.value })} placeholder="New: Investments 📈" />
          </div>
        </div>
        <div className="field">
          <label>Message</label>
          <textarea className="input" rows={3} maxLength={400} value={n.body} onChange={(e) => setN({ ...n, body: e.target.value })} placeholder="Track stocks, gold and deposits in More → Investments." />
        </div>
        <div className="field">
          <label>Link when tapped (optional, https)</label>
          <input className="input" type="url" value={n.url} onChange={(e) => setN({ ...n, url: e.target.value.trim() })} placeholder="https://…" style={{ borderColor: okUrl(n.url) ? undefined : 'var(--red)' }} />
        </div>
        <button className="btn primary block" disabled={busy || !n.title.trim() || !n.body.trim()} onClick={post}>
          {busy ? 'Posting…' : 'Post to all apps'}
        </button>
      </div>
      <div className="card">
        <b>Posted</b>
        {!list ? (
          <Skel h={120} />
        ) : (
          <div className="vstack" style={{ marginTop: 10 }}>
            {list.map((x) => (
              <div key={x.id} className="hstack" style={{ gap: 10, alignItems: 'flex-start', borderBottom: '1px solid var(--sep)', paddingBottom: 10, opacity: x.active ? 1 : 0.5 }}>
                <span style={{ fontSize: 22 }}>{x.icon}</span>
                <div className="grow" style={{ minWidth: 0 }}>
                  <b style={{ fontSize: 14.5 }}>{x.title}</b>
                  <div className="muted" style={{ fontSize: 13.5 }}>{x.body}</div>
                  <div className="muted" style={{ fontSize: 12 }}>{new Date(x.at).toLocaleString()}</div>
                </div>
                <Toggle on={x.active} onChange={async (v) => (await src.setNoticeActive(x.id, v), load())} />
                <button
                  className="icon-btn"
                  style={{ width: 34, height: 34 }}
                  aria-label="Delete"
                  onClick={async () => {
                    if (await confirmDialog({ title: 'Delete this notification?', text: 'Apps that already received it keep it.', ok: 'Delete', danger: true })) (await src.deleteNotice(x.id), load())
                  }}
                >
                  <Icon name="trash" size={16} />
                </button>
              </div>
            ))}
            {!list.length && <div className="muted">Nothing posted yet.</div>}
          </div>
        )}
      </div>
      {node}
    </div>
  )
}

// ───────────────────────── App store links + investment ideas ─────────────────────────
export function AppLinks({ src }: { src: Source }) {
  const [cfg, setCfg] = useState<AppConfig | null>(null)
  const [stores, setStores] = useState({ ios: '', android: '' })
  const [tips, setTips] = useState<InvestTip[]>([])
  const { node, flash } = useFlash()
  useEffect(() => {
    src.config().then((c) => {
      setCfg(c)
      setStores({ ios: c.stores?.ios ?? '', android: c.stores?.android ?? '' })
      setTips(c.invest ?? [])
    })
  }, [src])
  if (!cfg) return <Skel h={260} r={20} />

  const saveStores = async () => {
    if (!okUrl(stores.ios) || !okUrl(stores.android)) return flash('⚠️ Links must start with https://')
    await src.saveConfig({ stores })
    flash('✅ Saved. The website banner updates on next open')
  }
  const saveTips = async () => {
    const clean = tips.filter((t) => t.title.trim()).map((t) => ({ title: t.title.trim().slice(0, 80), text: t.text?.trim().slice(0, 200) || '', emoji: t.emoji || '💡', url: t.url?.trim() || '', sponsored: !!t.sponsored }))
    if (clean.some((t) => !okUrl(t.url))) return flash('⚠️ Links must start with https://')
    await src.saveConfig({ invest: clean.slice(0, 12) })
    setTips(clean)
    flash('✅ Investment ideas saved')
  }
  const setTip = (i: number, p: Partial<InvestTip>) => setTips(tips.map((t, n) => (n === i ? { ...t, ...p } : t)))

  return (
    <div className="vstack" style={{ maxWidth: 980 }}>
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="card">
          <b>📱 App store links</b>
          <p className="muted" style={{ fontSize: 13.5, margin: '4px 0 12px', lineHeight: 1.5 }}>
            People using the website on an iPhone or Android phone see a small banner: <i>“Money Note is better in the app”</i> with a Get button. If they already have the app, it offers to open it. Leave empty to hide the banner.
          </p>
          <div className="field">
            <label>App Store (iPhone)</label>
            <input className="input" type="url" placeholder="https://apps.apple.com/app/id…" value={stores.ios} onChange={(e) => setStores({ ...stores, ios: e.target.value.trim() })} style={{ borderColor: okUrl(stores.ios) ? undefined : 'var(--red)' }} />
          </div>
          <div className="field">
            <label>Google Play (Android)</label>
            <input className="input" type="url" placeholder="https://play.google.com/store/apps/details?id=com.monynote.app" value={stores.android} onChange={(e) => setStores({ ...stores, android: e.target.value.trim() })} style={{ borderColor: okUrl(stores.android) ? undefined : 'var(--red)' }} />
          </div>
          <button className="btn primary block" onClick={saveStores}>
            Save links
          </button>
        </div>
        <div className="card">
          <div className="muted" style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.05em' }}>
            BANNER PREVIEW
          </div>
          <div className="glass" style={{ marginTop: 10, borderRadius: 18, padding: 10, display: 'flex', alignItems: 'center', gap: 10, boxShadow: 'none' }}>
            <img src="/icon-192.png" width={40} height={40} style={{ borderRadius: 10 }} alt="" />
            <div className="grow" style={{ minWidth: 0 }}>
              <b style={{ fontSize: 14 }}>Money Note is better in the app</b>
              <div className="muted" style={{ fontSize: 12 }}>Faster, widgets, auto bank SMS</div>
            </div>
            <span className="btn sm primary">Get</span>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="hstack" style={{ justifyContent: 'space-between' }}>
          <div>
            <b>📈 Investment ideas & offers</b>
            <div className="muted" style={{ fontSize: 13.5 }}>Shown on More → Investments. Mark partner offers as Sponsored (it is shown to users).</div>
          </div>
          <button className="btn sm" disabled={tips.length >= 12} onClick={() => setTips([...tips, { title: '', text: '', emoji: '💡', url: '', sponsored: false }])}>
            <Icon name="plus" size={16} /> Add
          </button>
        </div>
        <div className="vstack mt">
          {tips.map((t, i) => (
            <div key={i} style={{ display: 'grid', gridTemplateColumns: '60px 1fr 1fr auto auto', gap: 8, alignItems: 'center' }}>
              <input className="input" maxLength={4} value={t.emoji ?? ''} onChange={(e) => setTip(i, { emoji: e.target.value })} style={{ textAlign: 'center', fontSize: 20, padding: 0 }} />
              <div className="vstack" style={{ gap: 6 }}>
                <input className="input" placeholder="Title, e.g. Start a gold SIP" value={t.title} onChange={(e) => setTip(i, { title: e.target.value })} />
                <input className="input" placeholder="Short text" value={t.text ?? ''} onChange={(e) => setTip(i, { text: e.target.value })} />
              </div>
              <input className="input" type="url" placeholder="https:// (optional)" value={t.url ?? ''} onChange={(e) => setTip(i, { url: e.target.value.trim() })} style={{ borderColor: okUrl(t.url) ? undefined : 'var(--red)' }} />
              <label className="hstack" style={{ gap: 6, fontSize: 13 }}>
                <Toggle on={!!t.sponsored} onChange={(v) => setTip(i, { sponsored: v })} /> Sponsored
              </label>
              <button className="icon-btn" style={{ width: 34, height: 34 }} aria-label="Remove" onClick={() => setTips(tips.filter((_, n) => n !== i))}>
                <Icon name="trash" size={16} />
              </button>
            </div>
          ))}
          {!tips.length && <div className="muted">No ideas yet. The app shows “coming soon”.</div>}
        </div>
        <button className="btn primary block mt" onClick={saveTips}>
          Save ideas
        </button>
      </div>
      {node}
    </div>
  )
}
