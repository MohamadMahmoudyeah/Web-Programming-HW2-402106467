import { defineConfig } from '@playwright/test'

const origin = 'http://127.0.0.1:4173'

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  forbidOnly: true,
  workers: 2,
  use: {
    browserName: 'chromium',
    baseURL: origin,
  },
  webServer: {
    command: 'pnpm dev --host 127.0.0.1 --port 4173 --strictPort',
    url: origin,
    reuseExistingServer: false,
  },
})
