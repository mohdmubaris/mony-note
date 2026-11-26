/**
 * Mony Note for Windows (Electron).
 * Security: sandboxed renderer, context isolation, no Node in the page, strict CSP,
 * navigation locked to the app, only https links open externally, minimal permissions.
 */
const { app, BrowserWindow, Menu, Notification, Tray, ipcMain, nativeImage, nativeTheme, net, protocol, screen, session, shell } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const DIST = path.join(__dirname, '..', 'dist')
const ORIGIN = 'app://mony'
const STATE_FILE = path.join(app.getPath('userData'), 'window-state.json')
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval' https://www.gstatic.com",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.googleapis.com https://*.cloudfunctions.net https://*.run.app https://open.er-api.com",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-src 'none'",
  "form-action 'self'",
].join('; ')

app.setAppUserModelId('com.monynote.app')
nativeTheme.themeSource = 'system'

// one instance only: a second launch focuses the existing window
if (!app.requestSingleInstanceLock()) app.quit()

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }])

/** @type {BrowserWindow | null} */ let win = null
/** @type {BrowserWindow | null} */ let widget = null
/** @type {Tray | null} */ let tray = null
let quitting = false

function readState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'))
  } catch {
    return {}
  }
}
function writeState(patch) {
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify({ ...readState(), ...patch }))
  } catch {}
}
function onScreen(b) {
  if (!b) return undefined
  const visible = screen.getAllDisplays().some((d) => b.x >= d.bounds.x - 50 && b.y >= d.bounds.y - 50 && b.x < d.bounds.x + d.bounds.width && b.y < d.bounds.y + d.bounds.height)
  return visible ? b : undefined
}

function serveApp() {
  protocol.handle('app', async (req) => {
    const { pathname } = new URL(req.url)
    // service workers aren't used in the desktop app
    if (pathname === '/registerSW.js' || pathname === '/sw.js') return new Response('', { headers: { 'content-type': 'text/javascript' } })
    let file = path.normalize(path.join(DIST, decodeURIComponent(pathname)))
    // path traversal guard: must stay inside dist/ (with the separator, so "dist-admin" etc. don't match)
    if (file !== DIST && !file.startsWith(DIST + path.sep)) return new Response('Forbidden', { status: 403 })
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html')
    const res = await net.fetch(pathToFileURL(file).toString())
    const headers = new Headers(res.headers)
    if (file.endsWith('.mjs') || file.endsWith('.js')) headers.set('content-type', 'text/javascript')
    headers.set('Content-Security-Policy', CSP)
    headers.set('X-Content-Type-Options', 'nosniff')
    return new Response(res.body, { status: res.status, headers })
  })
}

function harden(w) {
  // only https links leave the app, and they open in the user's browser
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url)
    return { action: 'deny' }
  })
  w.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(ORIGIN + '/')) {
      e.preventDefault()
      if (url.startsWith('https://')) shell.openExternal(url)
    }
  })
  w.webContents.on('will-attach-webview', (e) => e.preventDefault())
}

const webPreferences = () => ({
  preload: path.join(__dirname, 'preload.cjs'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  webSecurity: true,
  spellcheck: false,
  devTools: !app.isPackaged,
})

function createMain() {
  const s = readState()
  win = new BrowserWindow({
    ...(onScreen(s.main) ?? { width: 1280, height: 840 }),
    minWidth: 380,
    minHeight: 600,
    show: false,
    title: 'Mony Note',
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: webPreferences(),
  })
  if (s.maximized) win.maximize()
  harden(win)
  win.loadURL(`${ORIGIN}/index.html`)
  win.once('ready-to-show', () => win.show())
  const save = () => win && !win.isMinimized() && writeState({ main: win.getNormalBounds(), maximized: win.isMaximized() })
  win.on('resize', save)
  win.on('move', save)
  // closing keeps Mony Note in the tray (quick add + widget stay available)
  win.on('close', (e) => {
    if (quitting) return
    e.preventDefault()
    win.hide()
    if (!readState().trayHintShown && Notification.isSupported()) {
      new Notification({ title: 'Mony Note is still running', body: 'Find it in the system tray. Right-click the icon to quit.' }).show()
      writeState({ trayHintShown: true })
    }
  })
}

function showMain(action) {
  if (!win) createMain()
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
  if (action) win.webContents.send('mony:action', action)
}

function toggleWidget(force) {
  const on = force ?? !widget
  if (!on) {
    widget?.close()
    return
  }
  if (widget) return widget.focus()
  const s = readState()
  const area = screen.getPrimaryDisplay().workArea
  widget = new BrowserWindow({
    ...(onScreen(s.widget) ?? { width: 360, height: 420, x: area.x + area.width - 380, y: area.y + 20 }),
    minWidth: 240,
    minHeight: 200,
    frame: false,
    transparent: true,
    resizable: true,
    alwaysOnTop: !!s.widgetOnTop,
    skipTaskbar: true,
    title: 'Mony Note widget',
    backgroundColor: '#00000000',
    webPreferences: webPreferences(),
  })
  harden(widget)
  widget.loadURL(`${ORIGIN}/index.html?widget=1`)
  const save = () => widget && writeState({ widget: widget.getBounds() })
  widget.on('resize', save)
  widget.on('move', save)
  widget.on('closed', () => {
    widget = null
    writeState({ widgetOpen: quitting ? readState().widgetOpen : false })
    buildTray()
  })
  writeState({ widgetOpen: true })
  buildTray()
}

function buildTray() {
  const s = readState()
  const icon = nativeImage.createFromPath(path.join(__dirname, 'tray.png'))
  if (!tray) {
    tray = new Tray(icon)
    tray.setToolTip('Mony Note')
    tray.on('click', () => showMain())
  }
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open Mony Note', click: () => showMain() },
      { type: 'separator' },
      { label: '💸  Add expense', click: () => showMain('?new=expense') },
      { label: '💰  Add income', click: () => showMain('?new=income') },
      { label: '🧾  Scan receipt', click: () => showMain('?new=expense&scan=1') },
      { type: 'separator' },
      { label: 'Desktop widget', type: 'checkbox', checked: !!widget, click: () => toggleWidget() },
      {
        label: 'Widget always on top',
        type: 'checkbox',
        checked: !!s.widgetOnTop,
        click: (m) => {
          writeState({ widgetOnTop: m.checked })
          widget?.setAlwaysOnTop(m.checked)
        },
      },
      {
        label: 'Start with Windows',
        type: 'checkbox',
        checked: app.getLoginItemSettings().openAtLogin,
        click: (m) => app.setLoginItemSettings({ openAtLogin: m.checked, args: ['--hidden'] }),
      },
      { type: 'separator' },
      {
        label: 'Quit Mony Note',
        click: () => {
          quitting = true
          app.quit()
        },
      },
    ]),
  )
}

// ───────── renderer → main (validated) ─────────
// only our own page (app://mony) may use these channels
const fromApp = (e) => {
  try {
    return new URL(e.senderFrame?.url ?? '').origin === new URL(ORIGIN + '/').origin
  } catch {
    return false
  }
}
ipcMain.on('mony:open-external', (e, url) => {
  if (!fromApp(e) || typeof url !== 'string' || url.length >= 2000) return
  try {
    if (new URL(url).protocol === 'https:') shell.openExternal(url)
  } catch {}
})
ipcMain.on('mony:widget-action', (e, href) => {
  if (fromApp(e) && typeof href === 'string' && /^\?[a-z=&0-9]+$/i.test(href)) showMain(href)
})
ipcMain.on('mony:widget-close', (e) => fromApp(e) && toggleWidget(false))
ipcMain.on('mony:open-main', (e) => fromApp(e) && showMain())

app.on('second-instance', () => showMain())
app.on('before-quit', () => (quitting = true))

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  // allow only what the app needs; everything else is denied
  const allowed = new Set(['notifications', 'clipboard-read', 'clipboard-sanitized-write'])
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(allowed.has(perm)))
  session.defaultSession.setPermissionCheckHandler((_wc, perm) => allowed.has(perm))
  serveApp()
  createMain()
  buildTray()
  if (process.argv.includes('--hidden')) win.once('ready-to-show', () => win.hide())
  if (readState().widgetOpen) toggleWidget(true)
})

app.on('window-all-closed', () => {
  /* stay in tray */
})
