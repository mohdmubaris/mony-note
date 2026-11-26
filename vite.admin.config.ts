import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Separate build for the admin dashboard → dist-admin/
// It is deployed to its own (private) site and is NEVER bundled into the iOS/Android/desktop apps.
export default defineConfig({
  root: 'admin',
  envDir: '..',
  publicDir: '../public',
  base: '/',
  plugins: [react()],
  server: { port: 5190 },
  build: { outDir: '../dist-admin', emptyOutDir: true, target: 'es2022' },
})
