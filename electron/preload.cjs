// Minimal, validated bridge between the page and the desktop shell. No Node APIs are exposed.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('electron', {
  isDesktop: true,
  openExternal: (url) => {
    if (typeof url === 'string' && url.startsWith('https://')) ipcRenderer.send('mony:open-external', url)
  },
  widgetAction: (href) => ipcRenderer.send('mony:widget-action', String(href)),
  closeWidget: () => ipcRenderer.send('mony:widget-close'),
  openMain: () => ipcRenderer.send('mony:open-main'),
  onAction: (cb) => {
    const h = (_e, href) => cb(String(href))
    ipcRenderer.on('mony:action', h)
    return () => ipcRenderer.removeListener('mony:action', h)
  },
})
