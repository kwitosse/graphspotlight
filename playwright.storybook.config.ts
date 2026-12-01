import { defineConfig, devices } from '@playwright/test'

const port = 4291
const baseURL = 'http://127.0.0.1:' + port
export default defineConfig({
  testDir: './tests/storybook',
  timeout: 60_000,
  expect: { timeout: 12_000 },
  fullyParallel: true,
  workers: 2,
  use: { baseURL, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
      grep: /navigation and search/
    },
    {
      name: 'webkit-mobile',
      use: { ...devices['iPhone 13'] },
      grep: /navigation and search/
    }
  ],
  webServer: {
    command:
      'pnpm exec vite preview --outDir dist/site --host 127.0.0.1 --port ' +
      port +
      ' --strictPort',
    url: baseURL + '/storybook/index.json',
    reuseExistingServer: false
  }
})
