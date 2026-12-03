import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

// A Capacitor plugin answers EVERY property (also "then") — just like this fake.
// Returning one from an async function used to freeze all reminders.
const calls: string[] = []
const plugin = new Proxy(
  {},
  {
    get(_, prop) {
      if (prop === 'then') return () => {} // a native "then" that never calls back
      return async (arg?: { notifications?: unknown[] }) => {
        calls.push(String(prop))
        if (prop === 'checkPermissions') return { display: 'granted' }
        if (prop === 'getPending') return { notifications: [] }
        if (prop === 'schedule') return { notifications: arg?.notifications ?? [] }
        return {}
      }
    },
  },
)
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: plugin }))
vi.mock('../src/lib/nativeCapture', () => ({ createSoundChannel: async () => {} }))

describe('phone reminders with a real-looking plugin', () => {
  beforeAll(() => {
    const g = globalThis as unknown as { window?: unknown; Capacitor?: unknown }
    g.window ??= globalThis
    g.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android' }
  })
  afterAll(() => {
    delete (globalThis as unknown as { Capacitor?: unknown }).Capacitor
  })
  it('lists what is waiting without hanging', async () => {
    const { upcomingReminders } = await import('../src/lib/notify')
    await expect(Promise.race([upcomingReminders(), new Promise((_, rej) => setTimeout(() => rej(new Error('hung')), 2000))])).resolves.toEqual([])
  })
  it('schedules the daily check and reports the result', async () => {
    const { scheduleAll } = await import('../src/lib/notify')
    const d = { settings: { currency: 'AED' }, people: [], debts: [], planned: [], txs: [], goals: [], accounts: [], catMap: new Map() }
    const r = await Promise.race([scheduleAll(d as never, true), new Promise((_, rej) => setTimeout(() => rej(new Error('hung')), 3000))])
    expect(r).toMatchObject({ failed: 0 })
    expect((r as { planned: number }).planned).toBeGreaterThan(0)
    expect(calls).toContain('schedule')
  })
})
