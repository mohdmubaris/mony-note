import { defineConfig } from 'vitest/config'

// Firestore security-rule tests (need the Firestore emulator: `npm run test:rules`)
export default defineConfig({
  test: { include: ['tests-rules/**/*.test.ts'], environment: 'node', testTimeout: 30_000, fileParallelism: false },
})
