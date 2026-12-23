import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4191',
    viewport: { width: 1000, height: 700 },
    launchOptions: { executablePath: process.env.CHROMIUM_PATH }
  },
  webServer: {
    command: 'pnpm dev',
    url: 'http://127.0.0.1:4191/cytoscape/before.html',
    reuseExistingServer: !process.env.CI
  }
})
