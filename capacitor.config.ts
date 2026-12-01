import type { CapacitorConfig } from '@capacitor/cli'

// Android & iPhone apps wrap the same web app (dist/) — one codebase for every platform.
const config: CapacitorConfig = {
  appId: 'com.monynote.app',
  appName: 'Money Note',
  webDir: 'dist',
  android: { allowMixedContent: false },
  ios: { contentInset: 'never', scrollEnabled: true },
  server: { androidScheme: 'https' },
}

export default config
