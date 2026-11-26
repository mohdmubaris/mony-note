// Copies the receipt-scanner (Tesseract OCR) files into public/ocr so the app serves them itself.
// No public CDN is contacted at runtime → better privacy, works fully offline, stricter CSP.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const out = 'public/ocr'
mkdirSync(out, { recursive: true })
const files = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'worker.min.js'],
  // LSTM engine variants (the worker picks the fastest one the device supports)
  ...['tesseract-core-lstm', 'tesseract-core-simd-lstm', 'tesseract-core-relaxedsimd-lstm'].flatMap((n) => [
    [`node_modules/tesseract.js-core/${n}.js`, `${n}.js`],
    [`node_modules/tesseract.js-core/${n}.wasm.js`, `${n}.wasm.js`],
  ]),
  // English, "best_int": accurate and compact (≈2.9 MB)
  ['node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'eng.traineddata.gz'],
]
for (const [from, to] of files) {
  if (!existsSync(from)) throw new Error(`Missing ${from} — run npm install`)
  copyFileSync(from, join(out, to))
}
console.log(`OCR files ready in ${out} (${files.length} files)`)
