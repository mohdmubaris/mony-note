import { beforeEach, describe, expect, it } from 'vitest'
import { db, setSetting } from '../src/db'
import { DEFAULT_DONATION, donationAnswer, safeUrl, shouldAskForDonation } from '../src/lib/donate'
import { parseReceipt } from '../src/lib/ocr'
import { deriveKey, open, seal } from '../src/lib/vault'

describe('encrypted cloud backup (crypto)', () => {
  it('round-trips data and rejects a wrong passphrase', async () => {
    const salt = crypto.getRandomValues(new Uint8Array(16))
    const key = await deriveKey('correct horse battery staple', salt)
    const data = { transactions: [{ amount: 45.5, note: 'Carrefour' }] }
    const { iv, ct } = await seal(key, data)
    expect(ct).not.toContain('Carrefour') // nothing readable is stored
    expect(await open(key, iv, ct)).toEqual(data)
    const wrong = await deriveKey('wrong passphrase', salt)
    await expect(open(wrong, iv, ct)).rejects.toBeTruthy()
  })
})

describe('donation link safety & polite asking', () => {
  it('only https links can ever be opened', () => {
    expect(safeUrl('https://buymeacoffee.com/x')).toBe('https://buymeacoffee.com/x')
    expect(safeUrl('http://insecure.com')).toBeNull()
    expect(safeUrl('javascript:alert(1)')).toBeNull()
    expect(safeUrl('')).toBeNull()
  })

  beforeEach(async () => {
    localStorage.setItem('donation-cfg', JSON.stringify({ ...DEFAULT_DONATION, url: 'https://example.com/donate' }))
    await db.settings.delete('donate')
    await db.transactions.clear()
  })

  it('never asks a brand-new user', async () => {
    await setSetting('firstOpen', Date.now())
    expect(await shouldAskForDonation()).toBe(false)
  })

  it('asks an engaged user, then waits after "Maybe later", never after "Don\'t ask again"', async () => {
    await setSetting('firstOpen', Date.now() - 10 * 86400000)
    await db.transactions.bulkAdd(Array.from({ length: 25 }, (_, i) => ({ type: 'expense' as const, amount: 1, date: '2026-11-01T10:00', accountId: 1, source: 'manual' as const, createdAt: i })))
    // the donation pop-up is retired (Money Note Pro replaced it): never asks, whatever the answers
    expect(await shouldAskForDonation()).toBe(false)
    await donationAnswer('later')
    expect(await shouldAskForDonation()).toBe(false)
    await db.settings.delete('donate')
    await donationAnswer('never')
    expect(await shouldAskForDonation()).toBe(false)
  })

  it('does nothing without a donation link', async () => {
    localStorage.setItem('donation-cfg', JSON.stringify({ ...DEFAULT_DONATION, url: '' }))
    expect(await shouldAskForDonation()).toBe(false)
  })
})

describe('receipt reader', () => {
  it('finds merchant, date, VAT and total', () => {
    const r = parseReceipt(['CARREFOUR DUBAI', 'Date: 24/11/2026', 'Milk 2L 12.50', 'Subtotal 49.50', 'VAT 5% 2.48', 'TOTAL AED 51.98'].join('\n'))
    expect(r).toMatchObject({ merchant: 'CARREFOUR DUBAI', date: '2026-11-24', tax: 2.48, total: 51.98, currency: 'AED' })
  })
})
