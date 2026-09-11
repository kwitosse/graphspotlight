import { defineConfig, devices } from '@playwright/test'

const port = Number(process.env.GRAPHORA_TEST_PORT ?? 4173)
const deployedBaseUrl = process.env.GRAPHORA_BASE_URL

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never' }]]
    : [['list']],
  timeout: 30_000,
  expect: {
    timeout: 5_000
  },
  use: {
    baseURL: deployedBaseUrl ?? `http://127.0.0.1:${port}`,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure'
  },
  webServer: deployedBaseUrl
    ? undefined
    : {
        command: [
          ...(process.env.GRAPHORA_SKIP_BUILD === '1'
            ? []
            : ['pnpm site:build']),
          `pnpm exec vite preview --outDir dist/site --host 127.0.0.1 --port ${String(port)} --strictPort`
        ].join(' && '),
        url: `http://127.0.0.1:${port}/docs/`,
        reuseExistingServer: false,
        timeout: 180_000
      },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] }
    }
  ]
})
