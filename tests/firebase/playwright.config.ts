import base from '../../playwright.config.ts'
import { defineConfig } from '@playwright/test'
export default defineConfig({
  ...base,
  testDir: '.',
  testMatch: 'rooms.spec.ts',
  webServer: {
    command: 'npx vite preview --host 127.0.0.1 --port 4279 --strictPort',
    cwd: process.cwd(),
    url: 'http://127.0.0.1:4279'
  },
  use: { ...base.use, baseURL: 'http://127.0.0.1:4279' },
  expect: { timeout: 5000 }
})
