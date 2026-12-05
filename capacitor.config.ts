import type { CapacitorConfig } from '@capacitor/cli'

// Android & iPhone apps wrap the same web app (dist/) — one codebase for every platform.
const config: CapacitorConfig = {
  appId: 'com.monynote.app',
  appName: 'Money Note',
  webDir: 'dist',
  android: { allowMixedContent: false },
  ios: { contentInset: 'never', scrollEnabled: true },
  server: { androidScheme: 'https' },
  // Google (iPhone + Android) and Apple (iPhone) sign-in sheets; Facebook / Twitter SDKs are not bundled
  plugins: { SocialLogin: { providers: { google: true, apple: true, facebook: false, twitter: false }, logLevel: 1 } },
}

export default config
