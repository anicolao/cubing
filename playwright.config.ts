import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  retries: 0,
  expect: { timeout: 2000 },
  webServer: {
    command: 'npx vite preview --host 127.0.0.1 --port 4278 --strictPort',
    url: 'http://127.0.0.1:4278'
  },
  use: {
    baseURL: 'http://127.0.0.1:4278',
    browserName: 'chromium',
    viewport: { width: 1240, height: 920 },
    actionTimeout: 2000,
    navigationTimeout: 2000,
    deviceScaleFactor: 1,
    locale: 'en-CA',
    timezoneId: 'UTC',
    reducedMotion: 'reduce',
    launchOptions: {
      args: [
        '--disable-gpu',
        '--disable-partial-raster',
        '--font-render-hinting=none',
        '--force-color-profile=srgb'
      ]
    },
    screenshot: 'only-on-failure'
  }
})
