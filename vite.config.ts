import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { legalHtml, PRIVACY, SUPPORT, TERMS } from './src/lib/legal.ts'

/** Public /privacy.html and /terms.html (required by the App Store & Play Store), from the same text as the app */
function legalPages(): Plugin {
  const pages: Record<string, () => string> = {
    'privacy.html': () => legalHtml(PRIVACY, { href: './terms.html', label: 'Terms of Use' }),
    'terms.html': () => legalHtml(TERMS, { href: './privacy.html', label: 'Privacy Policy' }),
    'support.html': () => legalHtml(SUPPORT, { href: './privacy.html', label: 'Privacy Policy' }),
  }
  return {
    name: 'mony-legal-pages',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const page = pages[(req.url ?? '').replace(/^\//, '').split('?')[0]]
        if (!page) return next()
        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        res.end(page())
      })
    },
    generateBundle() {
      for (const [fileName, html] of Object.entries(pages)) this.emitFile({ type: 'asset', fileName, source: html() })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  // relative base so the same build runs on the web, inside Capacitor (iOS/Android) and Electron (desktop)
  base: './',
  plugins: [
    react(),
    legalPages(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // the receipt scanner (~7 MB) is not pre-downloaded; it's cached the first time it's used
        globIgnores: ['ocr/**', 'firebase-messaging-sw.js'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/(privacy|terms|support)\.html$/],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/ocr/'),
            handler: 'CacheFirst',
            options: { cacheName: 'mony-ocr', expiration: { maxEntries: 20 } },
          },
        ],
      },
      manifest: {
        name: 'Money Note',
        short_name: 'Money Note',
        description: 'Track every moment of your money.',
        start_url: './',
        scope: './',
        display: 'standalone',
        display_override: ['window-controls-overlay', 'standalone'],
        orientation: 'any',
        background_color: '#000000',
        theme_color: '#000000',
        categories: ['finance', 'productivity'],
        // lets the website know when the Android app is installed ("Open in app" banner)
        related_applications: [{ platform: 'play', id: 'com.monynote.app', url: 'https://play.google.com/store/apps/details?id=com.monynote.app' }],
        prefer_related_applications: false,
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // "Share" a bank SMS / email from any app → lands in Money Note's capture inbox
        share_target: {
          action: './',
          method: 'GET',
          params: { title: 'title', text: 'text', url: 'url' },
        },
        shortcuts: [
          { name: 'Add transaction', url: './?new=1', icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
          { name: 'Capture inbox', url: './?open=inbox', icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
        ],
      },
    }),
  ],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('tesseract') || id.includes('pdfjs')) return 'scanner'
          if (id.includes('framer-motion') || id.includes('motion-dom')) return 'motion'
          if (id.includes('dexie')) return 'db'
        },
      },
    },
  },
})
