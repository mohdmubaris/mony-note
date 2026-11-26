/**
 * Pick a friend from the phone's contacts.
 *  - iPhone / Android app: native contact picker (only the chosen contact is shared with the app)
 *  - Android Chrome: the browser's Contact Picker
 *  - anywhere else: import a contact card (.vcf)
 * Nothing is uploaded; only the name and one phone number are kept.
 */
export interface PickedContact {
  name?: string
  phone?: string
}

const isNative = () => !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
type WebContacts = { select: (props: string[], o: { multiple: boolean }) => Promise<{ name?: string[]; tel?: string[] }[]> }
const webContacts = () => (navigator as unknown as { contacts?: WebContacts }).contacts

/** true when a real contact picker exists on this device */
export const canPickContact = () => isNative() || !!webContacts()?.select

export async function pickContact(): Promise<PickedContact | null> {
  if (isNative()) {
    const { Contacts } = await import('@capacitor-community/contacts')
    const r = await Contacts.pickContact({ projection: { name: true, phones: true } })
    const c = r?.contact
    if (!c) return null
    const name = c.name?.display || [c.name?.given, c.name?.family].filter(Boolean).join(' ')
    return { name: name || undefined, phone: c.phones?.[0]?.number ?? undefined }
  }
  const wc = webContacts()
  if (wc?.select) {
    const [c] = await wc.select(['name', 'tel'], { multiple: false })
    return c ? { name: c.name?.[0], phone: c.tel?.[0] } : null
  }
  return null
}

/** Reads the first contact in a .vcf (vCard) file */
export function parseVCard(text: string): PickedContact | null {
  const unfold = text.replace(/\r?\n[ \t]/g, '')
  const fn = unfold.match(/^FN[^:]*:(.+)$/im)?.[1]?.trim()
  const n = unfold.match(/^N[^:]*:(.+)$/im)?.[1]?.split(';')
  const tel = unfold.match(/^TEL[^:]*:(.+)$/im)?.[1]?.trim()
  const name = fn || (n ? [n[1], n[0]].filter(Boolean).join(' ').trim() : undefined)
  if (!name && !tel) return null
  return { name: name?.slice(0, 60), phone: tel?.slice(0, 30) }
}
