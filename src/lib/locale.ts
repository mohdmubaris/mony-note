/**
 * Picks the user's currency from where they are.
 *  1) Before any permission: the device's time zone and language (e.g. Asia/Kolkata → INR) — instant, offline.
 *  2) With location permission: the GPS position is matched to a country ON THE DEVICE.
 *     Coordinates are never stored or sent anywhere; only the resulting country code is kept.
 */

const EURO = ['DE', 'FR', 'IT', 'ES', 'NL', 'BE', 'AT', 'IE', 'PT', 'FI', 'GR', 'LU', 'SK', 'SI', 'EE', 'LV', 'LT', 'MT', 'CY', 'HR']

export const COUNTRY_CURRENCY: Record<string, string> = {
  IN: 'INR', AE: 'AED', SA: 'SAR', QA: 'QAR', KW: 'KWD', BH: 'BHD', OM: 'OMR',
  GB: 'GBP', US: 'USD', CA: 'CAD', AU: 'AUD', NZ: 'NZD', CH: 'CHF', TR: 'TRY',
  PK: 'PKR', BD: 'BDT', LK: 'LKR', NP: 'NPR', PH: 'PHP', EG: 'EGP', JO: 'JOD',
  SG: 'SGD', MY: 'MYR', JP: 'JPY', CN: 'CNY', ZA: 'ZAR',
  ...Object.fromEntries(EURO.map((c) => [c, 'EUR'])),
}

export const COUNTRY_NAME: Record<string, string> = {
  IN: 'India', AE: 'United Arab Emirates', SA: 'Saudi Arabia', QA: 'Qatar', KW: 'Kuwait', BH: 'Bahrain', OM: 'Oman',
  GB: 'United Kingdom', US: 'United States', CA: 'Canada', AU: 'Australia', NZ: 'New Zealand', CH: 'Switzerland', TR: 'Türkiye',
  PK: 'Pakistan', BD: 'Bangladesh', LK: 'Sri Lanka', NP: 'Nepal', PH: 'Philippines', EG: 'Egypt', JO: 'Jordan',
  SG: 'Singapore', MY: 'Malaysia', JP: 'Japan', CN: 'China', ZA: 'South Africa',
  DE: 'Germany', FR: 'France', IT: 'Italy', ES: 'Spain', NL: 'Netherlands', BE: 'Belgium', AT: 'Austria', IE: 'Ireland',
  PT: 'Portugal', FI: 'Finland', GR: 'Greece', LU: 'Luxembourg', SK: 'Slovakia', SI: 'Slovenia', EE: 'Estonia',
  LV: 'Latvia', LT: 'Lithuania', MT: 'Malta', CY: 'Cyprus', HR: 'Croatia',
}

// ───────── 1) time zone / language ─────────
const TZ: Record<string, string> = {
  'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Asia/Dubai': 'AE', 'Asia/Riyadh': 'SA', 'Asia/Qatar': 'QA', 'Asia/Kuwait': 'KW',
  'Asia/Bahrain': 'BH', 'Asia/Muscat': 'OM', 'Europe/London': 'GB', 'Europe/Belfast': 'GB', 'Europe/Dublin': 'IE',
  'Europe/Zurich': 'CH', 'Europe/Istanbul': 'TR', 'Asia/Karachi': 'PK', 'Asia/Dhaka': 'BD', 'Asia/Colombo': 'LK',
  'Asia/Kathmandu': 'NP', 'Asia/Katmandu': 'NP', 'Asia/Manila': 'PH', 'Africa/Cairo': 'EG', 'Asia/Amman': 'JO',
  'Asia/Singapore': 'SG', 'Asia/Kuala_Lumpur': 'MY', 'Asia/Tokyo': 'JP', 'Asia/Shanghai': 'CN', 'Africa/Johannesburg': 'ZA',
  'Pacific/Auckland': 'NZ', 'Europe/Berlin': 'DE', 'Europe/Paris': 'FR', 'Europe/Rome': 'IT', 'Europe/Madrid': 'ES',
  'Europe/Amsterdam': 'NL', 'Europe/Brussels': 'BE', 'Europe/Vienna': 'AT', 'Europe/Lisbon': 'PT', 'Europe/Helsinki': 'FI',
  'Europe/Athens': 'GR', 'Europe/Luxembourg': 'LU', 'Europe/Bratislava': 'SK', 'Europe/Ljubljana': 'SI', 'Europe/Tallinn': 'EE',
  'Europe/Riga': 'LV', 'Europe/Vilnius': 'LT', 'Europe/Malta': 'MT', 'Asia/Nicosia': 'CY', 'Europe/Zagreb': 'HR',
}
const CANADA = /^America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|St_Johns|Regina|Montreal|Moncton|Whitehorse|Yellowknife|Iqaluit|Glace_Bay|Goose_Bay|Swift_Current|Dawson_Creek|Fort_Nelson|Rankin_Inlet|Cambridge_Bay|Inuvik|Atikokan|Creston|Blanc-Sablon|Nipigon|Thunder_Bay|Rainy_River|Resolute|Dawson)$/

/** the country of the device's time zone (where the phone is set to), or null */
export function countryFromTimeZone(tz = deviceTimeZone()): string | null {
  if (TZ[tz]) return TZ[tz]
  if (CANADA.test(tz)) return 'CA'
  if (tz.startsWith('Australia/')) return 'AU'
  if (/^(America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Boise|Indiana|Kentucky|North_Dakota|Juneau|Sitka|Nome|Adak|Menominee|Yakutat|Metlakatla)|Pacific\/Honolulu|US\/)/.test(tz)) return 'US'
  return null
}
function deviceTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''
  } catch {
    return '' // old browser
  }
}

export function countryFromDevice(): string | null {
  const fromTz = countryFromTimeZone()
  if (fromTz) return fromTz
  // language region, e.g. "en-IN", "ar-AE"
  for (const l of navigator.languages ?? [navigator.language]) {
    const r = l?.split('-')[1]?.toUpperCase()
    if (r && COUNTRY_CURRENCY[r]) return r
  }
  return null
}

export function currencyFromDevice(): string {
  return COUNTRY_CURRENCY[countryFromDevice() ?? ''] ?? 'USD'
}

// ───────── 2) GPS → country, on the device ─────────
// [country, latMin, latMax, lonMin, lonMax], small countries first so they win over neighbours' boxes
const BOXES: [string, number, number, number, number][] = [
  ['BH', 25.5, 26.4, 50.3, 50.9], ['QA', 24.4, 26.2, 50.7, 51.7], ['KW', 28.5, 30.1, 46.5, 48.5], ['MT', 35.7, 36.1, 14.1, 14.6],
  ['LU', 49.4, 50.2, 5.7, 6.6], ['SG', 1.15, 1.48, 103.6, 104.1], ['CY', 34.5, 35.7, 32.2, 34.6], ['JO', 29.1, 33.4, 34.9, 39.3],
  ['AE', 22.6, 26.1, 51.58, 56.4], ['LK', 5.9, 9.9, 79.6, 81.9], ['NP', 26.3, 30.5, 80.0, 88.2], ['BD', 20.6, 26.7, 88.0, 92.7],
  ['CH', 45.8, 47.8, 5.9, 10.5], ['IE', 51.4, 55.4, -10.6, -6.0], ['GB', 49.8, 60.9, -8.7, 1.8], ['OM', 16.6, 26.4, 52.0, 59.9],
  ['SA', 16.3, 32.2, 34.5, 55.7], ['PK', 23.6, 37.1, 60.8, 77.9], ['IN', 6.5, 35.7, 68.1, 97.4], ['EG', 22, 31.7, 24.7, 36.9],
  ['TR', 35.8, 42.1, 26.0, 44.8], ['NZ', -47.3, -34.4, 166.4, 178.6], ['AU', -43.7, -10.6, 113.0, 153.7], ['ZA', -34.9, -22.1, 16.4, 32.9],
  ['PH', 4.5, 21.2, 116.9, 126.6], ['MY', 0.8, 7.4, 99.6, 119.3], ['JP', 24.0, 45.6, 122.9, 146.0], ['CN', 18.1, 53.6, 73.5, 134.8],
  ['CA', 41.7, 83.1, -141.0, -52.6], ['US', 24.4, 49.4, -125.0, -66.9], ['US', 51.2, 71.5, -170.0, -129.9], ['US', 18.9, 22.3, -160.3, -154.8],
  // (euro-area countries are recognised from the device time zone, e.g. Europe/Berlin)
]

export function countryFromCoords(lat: number, lon: number, tz: string | null = countryFromTimeZone()): string | null {
  const hits = BOXES.filter(([, a, b, c, d]) => lat >= a && lat <= b && lon >= c && lon <= d).map((x) => x[0])
  // only the time zone breaks ties — the language setting ("en-US") says nothing about where you are
  // in Europe the euro countries come from the time zone
  if (!hits.length) return tz && COUNTRY_CURRENCY[tz] === 'EUR' && lat > 34 && lat < 72 && lon > -11 && lon < 35 ? tz : null
  if (tz && hits.includes(tz)) return tz // the device time zone breaks ties near borders
  // simple border lines where neighbours' boxes overlap
  if (hits.includes('IN') && hits.includes('PK')) return lon < 68.8 + (lat - 24) * 0.75 ? 'PK' : 'IN'
  if (hits.includes('US') && hits.includes('CA')) {
    if (lon <= -95) return lat < 49 ? 'US' : 'CA'
    const ontario = lat >= 41.9 && lon > -83.5 && lon < -76.5 && lat > 42.9 - (lon + 83.5) * 0.02
    return lat >= 45 || ontario ? 'CA' : 'US'
  }
  return hits[0]
}

export interface LocateResult {
  ok: boolean
  country: string | null
  currency: string
  reason?: 'denied' | 'unavailable'
}

/** Asks for location permission (once) and returns the country + currency. Falls back to the device guess. */
export function locateCurrency(): Promise<LocateResult> {
  const fallback = (reason: LocateResult['reason']): LocateResult => {
    const c = countryFromDevice()
    return { ok: false, country: c, currency: COUNTRY_CURRENCY[c ?? ''] ?? 'USD', reason }
  }
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) return resolve(fallback('unavailable'))
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const c = countryFromCoords(p.coords.latitude, p.coords.longitude) ?? countryFromDevice()
        resolve({ ok: true, country: c, currency: COUNTRY_CURRENCY[c ?? ''] ?? currencyFromDevice() })
      },
      (e) => resolve(fallback(e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable')),
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 6 * 3600 * 1000 },
    )
  })
}

/** Rough example amounts for the intro screens, shown in the user's own currency */
const PER_AED: Record<string, number> = {
  AED: 1, INR: 23, USD: 0.27, EUR: 0.25, GBP: 0.21, SAR: 1, QAR: 1, KWD: 0.084, BHD: 0.1, OMR: 0.1, CAD: 0.38, AUD: 0.42,
  NZD: 0.46, CHF: 0.24, TRY: 9, PKR: 76, BDT: 33, LKR: 81, NPR: 37, PHP: 15.5, EGP: 13, JOD: 0.19, SGD: 0.36, MYR: 1.2,
  JPY: 41, CNY: 1.95, ZAR: 4.9,
}
export function sampleAmount(aed: number, currency: string) {
  const r = PER_AED[currency] ?? 1
  const v = aed * r
  return r < 5 ? Math.round(v * 2) / 2 : Math.round(v / 5) * 5
}
