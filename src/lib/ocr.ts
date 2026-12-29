/**
 * Receipt & bill scanner. Runs fully on-device:
 *  - Images → Tesseract OCR
 *  - PDFs   → embedded text (pdf.js); scanned PDFs fall back to OCR of page 1
 * Libraries are loaded lazily so they never slow down app start-up.
 */

export interface ReceiptData {
  merchant?: string
  total?: number
  tax?: number
  date?: string
  currency?: string
  text: string
}

const isPdf = (f: File) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
async function openPdf(file: File) {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  return pdfjs.getDocument({ data: await file.arrayBuffer() }).promise
}

export async function scanFile(file: File, onProgress?: (p: number, label: string) => void): Promise<ReceiptData> {
  let text = ''
  if (isPdf(file)) {
    onProgress?.(0.1, 'Reading PDF…')
    const pdf = await openPdf(file)
    for (let i = 1; i <= Math.min(pdf.numPages, 3); i++) {
      const page = await pdf.getPage(i)
      const content = await page.getTextContent()
      // rebuild lines from text items by y position
      const lines = new Map<number, string[]>()
      for (const it of content.items as { str: string; transform: number[] }[]) {
        const y = Math.round(it.transform[5])
        if (!lines.has(y)) lines.set(y, [])
        lines.get(y)!.push(it.str)
      }
      text += [...lines.entries()].sort((a, b) => b[0] - a[0]).map(([, s]) => s.join(' ')).join('\n') + '\n'
    }
    if (text.replace(/\s/g, '').length < 20) {
      // scanned PDF: render first page and OCR it
      const page = await pdf.getPage(1)
      const vp = page.getViewport({ scale: 2 })
      const canvas = document.createElement('canvas')
      canvas.width = vp.width
      canvas.height = vp.height
      await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport: vp }).promise
      text = await ocr(canvas, onProgress)
    }
  } else {
    text = await ocr(file, onProgress)
  }
  onProgress?.(1, 'Done')
  return { ...parseReceipt(text), text }
}

async function ocr(img: File | HTMLCanvasElement, onProgress?: (p: number, label: string) => void) {
  onProgress?.(0.05, 'Loading scanner…')
  const { createWorker } = await import('tesseract.js')
  // self-hosted engine + language data (copied by scripts/copy-ocr.mjs) — no CDN, works offline
  const base = new URL('ocr/', document.baseURI).href
  const worker = await createWorker('eng', 1, {
    workerPath: base + 'worker.min.js',
    corePath: base,
    langPath: base,
    gzip: true,
    workerBlobURL: false,
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') onProgress?.(0.3 + m.progress * 0.65, 'Reading receipt…')
    },
  })
  const { data } = await worker.recognize(img)
  await worker.terminate()
  return data.text
}

const AMT = /([0-9]{1,3}(?:[, ][0-9]{3})*(?:[.,][0-9]{2})|[0-9]+(?:[.,][0-9]{2}))/g
const toNum = (s: string) => {
  // "1,234.50" / "1 234,50" / "45.50"
  const cleaned = s.replace(/\s/g, '')
  if (/,\d{2}$/.test(cleaned) && !/\.\d{2}$/.test(cleaned)) return parseFloat(cleaned.replace(/\./g, '').replace(',', '.'))
  return parseFloat(cleaned.replace(/,/g, ''))
}

export function parseReceipt(text: string): Omit<ReceiptData, 'text'> {
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean)
  const out: Omit<ReceiptData, 'text'> = {}

  const totalRes = [
    /\b(grand\s*total|total\s*amount|amount\s*due|net\s*(?:amount|total)|total\s*(?:incl|inc)|balance\s*due|total\s*payable|amount\s*paid)\b/i,
    /\btotal\b/i,
  ]
  for (const re of totalRes) {
    const cand = lines.filter((l) => re.test(l) && !/sub\s*-?\s*total|total\s*(?:items|qty|vat|tax)/i.test(l))
    const nums = cand.flatMap((l) => [...l.matchAll(AMT)].map((m) => toNum(m[1])))
    if (nums.length) {
      out.total = Math.max(...nums)
      break
    }
  }
  if (out.total == null) {
    const all = lines.flatMap((l) => [...l.matchAll(AMT)].map((m) => toNum(m[1]))).filter((n) => n < 1_000_000)
    if (all.length) out.total = Math.max(...all)
  }

  const taxLine = lines.find((l) => /\b(vat|tax|gst|cgst|sgst)\b/i.test(l) && AMT.test(l))
  AMT.lastIndex = 0
  if (taxLine) {
    const n = [...taxLine.matchAll(AMT)].map((m) => toNum(m[1]))
    const t = n[n.length - 1]
    if (t != null && (out.total == null || t < out.total)) out.tax = t
  }

  const dateRe = [
    /\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/,
    /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/,
    /\b(\d{1,2})[\s-]([A-Za-z]{3,9})[\s-,]*(\d{2,4})\b/,
  ]
  for (const l of lines) {
    let m = l.match(dateRe[0])
    if (m) {
      out.date = iso(+m[1], +m[2], +m[3])
      break
    }
    m = l.match(dateRe[1])
    if (m) {
      const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]
      // assume day-first (UAE / India / UK), swap if impossible
      const [d, mo] = +m[2] > 12 ? [+m[2], +m[1]] : [+m[1], +m[2]]
      out.date = iso(y, mo, d)
      break
    }
    m = l.match(dateRe[2])
    if (m) {
      const mo = new Date(`${m[2]} 1, 2000`).getMonth() + 1
      if (mo) {
        const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]
        out.date = iso(y, mo, +m[1])
        break
      }
    }
  }

  const cur = text.match(/\b(AED|INR|USD|SAR|QAR|OMR|KWD|BHD|EUR|GBP|Rs\.?|₹|\$|€|£|DHS)/i)
  if (cur) {
    const c = cur[1].toUpperCase().replace('.', '')
    out.currency = c === 'RS' || c === '₹' ? 'INR' : c === '$' ? 'USD' : c === '€' ? 'EUR' : c === '£' ? 'GBP' : c === 'DHS' ? 'AED' : c
  }

  const merchant = lines
    .slice(0, 6)
    .find((l) => /[A-Za-z]{3}/.test(l) && !/(receipt|invoice|tax|trn|vat|tel|phone|www|date|bill\s*no|cashier|welcome)/i.test(l))
  if (merchant) out.merchant = merchant.replace(/[^\w&'.\- ]/g, '').trim().slice(0, 32)
  return out
}

function iso(y: number, m: number, d: number) {
  if (!y || !m || !d || m > 12 || d > 31) return undefined
  const p = (n: number) => String(n).padStart(2, '0')
  return `${y}-${p(m)}-${p(d)}`
}

/** Compress a photo to a small JPEG data URL for attaching to a transaction */
export async function compressImage(file: File, max = 1200): Promise<string> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * scale)
  c.height = Math.round(bmp.height * scale)
  const g = c.getContext('2d')!
  g.fillStyle = '#fff' // see-through pictures would turn black as JPEG
  g.fillRect(0, 0, c.width, c.height)
  g.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  return c.toDataURL('image/jpeg', 0.72)
}

/** A photo or PDF → one small picture. PDFs: the first 3 pages, one under the other. */
export async function fileToAttachment(file: File): Promise<string> {
  if (!isPdf(file)) return compressImage(file)
  const pdf = await openPdf(file)
  try {
    const pages: HTMLCanvasElement[] = []
    for (let i = 1; i <= Math.min(pdf.numPages, 3); i++) {
      const page = await pdf.getPage(i)
      const size = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: Math.min(1000 / size.width, 1600 / size.height) })
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(viewport.width)
      canvas.height = Math.round(viewport.height)
      await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport }).promise
      pages.push(canvas)
    }
    const all = document.createElement('canvas')
    all.width = Math.max(...pages.map((p) => p.width))
    all.height = pages.reduce((h, p) => h + p.height, 0)
    const g = all.getContext('2d')!
    g.fillStyle = '#fff'
    g.fillRect(0, 0, all.width, all.height)
    let y = 0
    for (const p of pages) {
      g.drawImage(p, 0, y)
      y += p.height
    }
    return all.toDataURL('image/jpeg', 0.72)
  } finally {
    void pdf.loadingTask.destroy()
  }
}
