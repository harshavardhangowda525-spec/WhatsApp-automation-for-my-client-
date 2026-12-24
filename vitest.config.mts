import path from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src'), 'server-only': path.resolve(import.meta.dirname, 'tests/empty.ts') } },
  test: { setupFiles: ['tests/setup.ts'], testTimeout: 30_000, hookTimeout: 60_000, fileParallelism: false },
})
