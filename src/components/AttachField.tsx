import { useRef, useState } from 'react'
import { useUI } from '../store'
import { Icon } from './Icon'
import { Sheet } from './ui'

/**
 * Optional attachment for any entry: a photo, screenshot or PDF.
 * Stored as one compressed picture (PDF pages are turned into a picture), so it opens on every device and stays small.
 * It stays on this device: not in sync or cloud backup, only in a backup file with "Include photos" on.
 */
export function AttachField({ value, onChange, compact }: { value?: string; onChange: (v: string | undefined) => void; compact?: boolean }) {
  const { toast } = useUI()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState(false)

  const pick = async (file: File) => {
    setBusy(true)
    try {
      const { fileToAttachment } = await import('../lib/ocr')
      onChange(await fileToAttachment(file))
    } catch {
      toast("Couldn't open that file. Try a photo or a PDF.", '⚠️')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={compact ? 'attach compact' : 'field attach'}>
      {!compact && <label>Attachment (optional)</label>}
      <div className="attach-row">
        {value ? (
          <>
            <button type="button" className="attach-view" onClick={() => setView(true)} aria-label="View attachment">
              <img src={value} alt="" />
              <span>Attached</span>
            </button>
            <button type="button" className="chip" disabled={busy} onClick={() => input.current?.click()}>
              {busy ? 'Adding…' : 'Change'}
            </button>
            <button type="button" className="icon-btn attach-x" onClick={() => onChange(undefined)} aria-label="Remove attachment">
              <Icon name="close" size={16} />
            </button>
          </>
        ) : (
          <button type="button" className="attach-add" disabled={busy} onClick={() => input.current?.click()}>
            <Icon name="clip" size={18} /> {busy ? 'Adding…' : compact ? 'Attach photo or PDF (optional)' : 'Attach photo or PDF'}
          </button>
        )}
      </div>
      <input
        ref={input}
        hidden
        type="file"
        data-attach
        accept="image/*,application/pdf"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = '' // the same file can be picked again
          if (f) void pick(f)
        }}
      />
      <Sheet open={view && !!value} onClose={() => setView(false)} title="Attachment">
        {value && <img src={value} alt="Attachment" style={{ width: '100%', borderRadius: 16, display: 'block' }} />}
      </Sheet>
    </div>
  )
}
