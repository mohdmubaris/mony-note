import { useEffect, useState } from 'react'
import { Icon } from '../components/Icon'
import { Logo } from '../components/Logo'
import { WidgetView } from '../components/Widget'
import { ensureSeed } from '../db'
import { computeWidget, defaultConfig } from '../lib/widgets'
import { useAppearance, useData, useTheme } from '../store'
import { currentPlan } from '../lib/plan'
import { LockedMini } from './Pro'
import type { ThemeMode, WidgetDef } from '../types'

type Bridge = { widgetAction: (h: string) => void; closeWidget: () => void; openMain: () => void }
const bridge = () => (window as unknown as { electron?: Bridge }).electron

const FALLBACK: WidgetDef[] = [
  { id: -1, type: 'safe', size: 'small', config: defaultConfig('safe'), order: 0, pinned: true },
  { id: -2, type: 'quickadd', size: 'small', config: defaultConfig('quickadd'), order: 1, pinned: true },
  { id: -3, type: 'month', size: 'medium', config: defaultConfig('month'), order: 2, pinned: true },
]

/** Floating desktop widget window (Windows app → tray → Desktop widget). Shares data with the main window live. */
export function DesktopWidget() {
  useEffect(() => {
    ensureSeed()
    document.documentElement.classList.add('widget-window')
  }, [])
  const d = useData()
  const [locked, setLocked] = useState(false)
  useEffect(() => {
    if (d) currentPlan().then((p) => setLocked(p.status === 'locked'))
  }, [d])
  useTheme(d?.settings.theme as ThemeMode | undefined)
  useAppearance(d?.settings)
  if (!d) return null
  const list = d.widgets.some((w) => w.pinned) ? d.widgets.filter((w) => w.pinned) : d.widgets.length ? d.widgets : FALLBACK
  return (
    <div className="dw glass">
      <div className="dw-bar">
        <Logo size={20} />
        <span className="grow" style={{ fontWeight: 700, fontSize: 13 }}>
          Money Note
        </span>
        <button className="dw-btn" onClick={() => bridge()?.openMain()} aria-label="Open Money Note" title="Open app">
          <Icon name="desktop" size={15} />
        </button>
        <button className="dw-btn" onClick={() => bridge()?.closeWidget()} aria-label="Close widget" title="Close widget">
          <Icon name="close" size={15} />
        </button>
      </div>
      {locked ? (
        <LockedMini />
      ) : (
      <div className="dw-body wgrid">
        <div className="wgrid-inner" style={{ ['--cols' as string]: 2, ['--gap' as string]: '10px' }}>
          {list.map((w) => (
            <div key={w.id} className={`wslot wslot-${w.size}`} onClick={() => w.type !== 'quickadd' && bridge()?.openMain()} style={{ cursor: 'pointer' }}>
              <WidgetView data={computeWidget(w, d)} size={w.size} config={w.config} onAction={(h) => bridge()?.widgetAction(h)} />
            </div>
          ))}
        </div>
      </div>
      )}
    </div>
  )
}
