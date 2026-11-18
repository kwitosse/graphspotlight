import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  testMatch: 'visitor.spec.ts',
  workers: 1,
  retries: 0,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  reporter: [['list']],
  outputDir:
    '../../../review-artifacts/documentation-references-2026-11-18/browser-artifacts',
  use: {
    browserName: 'chromium',
    baseURL: 'http://127.0.0.1:4391',
    viewport: { width: 1440, height: 1000 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure'
  },
  webServer: {
    command:
      'node node_modules/vite/bin/vite.js preview --outDir dist/examples/vanilla/documentation-references --host 127.0.0.1 --port 4391 --strictPort',
    cwd: '../../..',
    url: 'http://127.0.0.1:4391',
    reuseExistingServer: false,
    timeout: 30_000
  }
})
