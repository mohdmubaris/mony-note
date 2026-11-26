import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './index.css'
import { DesktopWidget } from './screens/DesktopWidget.tsx'
import { QuickBubble } from './screens/QuickBubble.tsx'

// The Windows app opens a second, small window with ?widget=1 for the floating desktop widget
const isWidget = new URLSearchParams(location.search).has('widget') && !!(window as unknown as { electron?: unknown }).electron

// …and ?bubble=1 for the floating quick-add bubble
const isBubble = new URLSearchParams(location.search).has('bubble') && !!(window as unknown as { electron?: unknown }).electron

createRoot(document.getElementById('root')!).render(<StrictMode>{isBubble ? <QuickBubble /> : isWidget ? <DesktopWidget /> : <App />}</StrictMode>)
