import { describe, expect, it } from 'vitest'
import { COUNTRY_CURRENCY, countryFromCoords, sampleAmount } from '../src/lib/locale'

const at = (lat: number, lon: number) => {
  const c = countryFromCoords(lat, lon, null) // no device time zone: the same result on every machine
  return c ? COUNTRY_CURRENCY[c] : null
}

describe('location → currency', () => {
  it('major cities', () => {
    expect(at(19.07, 72.88)).toBe('INR') // Mumbai
    expect(at(28.61, 77.21)).toBe('INR') // Delhi
    expect(at(25.2, 55.27)).toBe('AED') // Dubai
    expect(at(24.45, 54.38)).toBe('AED') // Abu Dhabi
    expect(at(25.29, 51.53)).toBe('QAR') // Doha
    expect(at(24.71, 46.68)).toBe('SAR') // Riyadh
    expect(at(29.37, 47.98)).toBe('KWD') // Kuwait City
    expect(at(26.23, 50.59)).toBe('BHD') // Manama
    expect(at(23.59, 58.41)).toBe('OMR') // Muscat
    expect(at(51.51, -0.13)).toBe('GBP') // London
    expect(at(53.35, -6.26)).toBe('EUR') // Dublin
    expect(at(40.71, -74.0)).toBe('USD') // New York
    expect(at(34.05, -118.24)).toBe('USD') // Los Angeles
    expect(at(-33.87, 151.21)).toBe('AUD') // Sydney
    expect(at(56.13, -106.35)).toBe('CAD') // central Canada
    expect(at(43.65, -79.38)).toBe('CAD') // Toronto
    expect(at(47.61, -122.33)).toBe('USD') // Seattle
    expect(at(49.28, -123.12)).toBe('CAD') // Vancouver
    expect(at(24.86, 67.0)).toBe('PKR') // Karachi
    expect(at(31.55, 74.34)).toBe('PKR') // Lahore
    expect(at(31.63, 74.87)).toBe('INR') // Amritsar
    expect(at(1.29, 103.85)).toBe('SGD') // Singapore
  })
  it('unknown places return null (falls back to the device setting)', () => {
    expect(at(0, -30)).toBeNull() // middle of the Atlantic
  })
  it('intro example amounts look natural in each currency', () => {
    expect(sampleAmount(45.5, 'AED')).toBe(45.5)
    expect(sampleAmount(86, 'INR')).toBe(1980)
    expect(sampleAmount(150, 'USD')).toBe(40.5)
  })
})
