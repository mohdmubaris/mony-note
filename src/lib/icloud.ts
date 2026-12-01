/**
 * iCloud Drive (and any other cloud folder: OneDrive, Google Drive for desktop, Dropbox …)
 *
 *  iPhone / iPad  → share sheet → "Save to Files" → iCloud Drive
 *  Mac / Windows  → pick the iCloud Drive folder once; the backup file then keeps itself up to date there
 *  Restore        → the file picker shows iCloud Drive on iPhone, and the iCloud folder on a computer
 */
import { getSetting, setSetting } from '../db'
import { backupJson, download } from './data'

const FILE = 'Money Note backup.json'

type DirHandle = FileSystemDirectoryHandle & {
  queryPermission?: (o: { mode: 'readwrite' }) => Promise<PermissionState>
  requestPermission?: (o: { mode: 'readwrite' }) => Promise<PermissionState>
}
type W = Window & {
  showSaveFilePicker?: (o: unknown) => Promise<FileSystemFileHandle>
  showDirectoryPicker?: (o: unknown) => Promise<DirHandle>
}
const w = () => window as W

/** can this browser keep a folder connected (computer: Chrome, Edge, the Windows app)? */
export const canAutoSave = () => typeof w().showDirectoryPicker === 'function'
const isApple = () => /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document

async function writeTo(fh: FileSystemFileHandle, text: string) {
  const out = await fh.createWritable()
  await out.write(text)
  await out.close()
}

/** One-off save. Returns how it was saved so the screen can say the right thing. */
export async function saveToICloud(includePhotos = false): Promise<'shared' | 'saved' | 'downloaded' | 'cancelled'> {
  const text = await backupJson(includePhotos)
  const file = new File([text], FILE, { type: 'application/json' })
  try {
    // phones/tablets: the share sheet has "Save to Files" → iCloud Drive
    if ((isApple() || !w().showSaveFilePicker) && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Money Note backup' })
      await setSetting('lastBackup', Date.now())
      return 'shared'
    }
    // computers: choose the iCloud Drive folder in the save dialog
    if (w().showSaveFilePicker) {
      const fh = await w().showSaveFilePicker!({ suggestedName: FILE, id: 'mony-icloud', types: [{ description: 'Money Note backup', accept: { 'application/json': ['.json'] } }] })
      await writeTo(fh, text)
      await setSetting('lastBackup', Date.now())
      return 'saved'
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return 'cancelled'
    throw e
  }
  download(FILE, text)
  await setSetting('lastBackup', Date.now())
  return 'downloaded'
}

export interface FolderState {
  connected: boolean
  name?: string
  /** the browser forgot the permission (after a restart) – one tap reconnects */
  needsTap?: boolean
  at?: number
}

export async function folderState(): Promise<FolderState> {
  const h = await getSetting<DirHandle | null>('icloudDir', null)
  if (!h || typeof h.getFileHandle !== 'function') return { connected: false }
  const p = (await h.queryPermission?.({ mode: 'readwrite' })) ?? 'granted'
  return { connected: true, name: h.name, needsTap: p !== 'granted', at: (await getSetting<number | null>('icloudAuto', null)) ?? undefined }
}

/** Pick the iCloud Drive folder once (computer) and save the first backup into it */
export async function connectFolder() {
  const h = await w().showDirectoryPicker!({ id: 'mony-icloud', mode: 'readwrite', startIn: 'documents' })
  await setSetting('icloudDir', h)
  await saveToFolder(true)
  return h.name
}
export async function disconnectFolder() {
  await setSetting('icloudDir', null)
}

/** Write the backup into the connected folder. `ask` = may show the permission prompt (needs a tap). */
export async function saveToFolder(ask = false): Promise<boolean> {
  const h = await getSetting<DirHandle | null>('icloudDir', null)
  if (!h || typeof h.getFileHandle !== 'function') return false
  let p = (await h.queryPermission?.({ mode: 'readwrite' })) ?? 'granted'
  if (p !== 'granted' && ask) p = (await h.requestPermission?.({ mode: 'readwrite' })) ?? 'denied'
  if (p !== 'granted') return false
  await writeTo(await h.getFileHandle(FILE, { create: true }), await backupJson(false))
  await setSetting('icloudAuto', Date.now())
  return true
}

/** called every few minutes / when the app goes to the background */
let lastAuto = 0
export async function autoSaveTick() {
  if (Date.now() - lastAuto < 5 * 60 * 1000) return
  lastAuto = Date.now()
  await saveToFolder(false).catch(() => {})
}
