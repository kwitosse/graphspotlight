import { defineConfig, devices } from '@playwright/test'

const port = 4291
/**
 * Pull requests run every story check in Chromium, and only navigation in the
 * other two browsers. `GRAPHORA_STORYBOOK_ALL=1` runs every story check there:
 * `GRAPHORA_STORYBOOK_ALL=1 pnpm storybook:smoke --project firefox --project webkit`.
 */
const everySpec = process.env.GRAPHORA_STORYBOOK_ALL === '1'
const baseURL = 'http://127.0.0.1:' + port
export default defineConfig({
  testDir: './tests/storybook',
  timeout: 60_000,
  expect: { timeout: 12_000 },
  fullyParallel: true,
  workers: process.env.CI ? 3 : 2,
  use: {
    baseURL,
    // CI keeps no traces, and recording them slows every test down.
    trace: process.env.CI ? 'off' : 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: { executablePath: '/opt/pw-browsers/chromium_headless_shell',
          args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']
        }
      }
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
      grep: everySpec ? undefined : /navigation and search/
    },
    ...(everySpec
      ? [{ name: 'webkit', use: { ...devices['Desktop Safari'] } }]
      : []),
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
