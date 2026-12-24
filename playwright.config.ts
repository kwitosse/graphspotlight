import { defineConfig, devices } from '@playwright/test'

const port = Number(process.env.GRAPHORA_TEST_PORT ?? 4173)
const deployedBaseUrl = process.env.GRAPHORA_BASE_URL

/**
 * Firefox and WebKit run a curated core-flow subset and are opt-in:
 * `GRAPHORA_E2E_BROWSERS=firefox,webkit pnpm test:e2e:built --project firefox --project webkit`.
 * Chromium stays the only default project so CI minutes do not triple.
 * `GRAPHORA_E2E_ALL=1` runs every spec there instead of the core flows.
 */
const crossBrowserCoreFlows = [
  'landing-page.spec.ts',
  'first-graph-preview.spec.ts',
  'quick-start-source-panel.spec.ts',
  'explorer.spec.ts',
  'website-keyboard-recovery.spec.ts',
  'keyboard.spec.ts',
  'csv-import.spec.ts',
  'own-data-playground.spec.ts',
  'playground.spec.ts',
  'bitmap-export.spec.ts',
  'image-export-recovery.spec.ts',
  'site-navigation.spec.ts',
  'core-responsive-stress.spec.ts',
  'subtree-packing.spec.ts',
  'html-nodes.spec.ts'
]
// Reads the system clipboard through Chromium-only permissions. Other copy
// flows use tests/e2e/support/clipboard.ts and run everywhere.
const chromiumOnlyChecks = /keeps the running graph while inspecting source/
const everySpec = process.env.GRAPHORA_E2E_ALL === '1'
const crossBrowserProjects = (process.env.GRAPHORA_E2E_BROWSERS ?? '')
  .split(',')
  .map((name) => name.trim())
  .filter((name): name is 'firefox' | 'webkit' =>
    ['firefox', 'webkit'].includes(name)
  )
  .map((name) => ({
    name,
    testMatch: everySpec
      ? undefined
      : name === 'webkit'
        ? [...crossBrowserCoreFlows, 'gallery-mobile-scroll.spec.ts']
        : crossBrowserCoreFlows,
    grepInvert: chromiumOnlyChecks,
    use: {
      ...devices[name === 'firefox' ? 'Desktop Firefox' : 'Desktop Safari'],
      // Several checks read Canvas pixels at CSS positions.
      deviceScaleFactor: 1
    }
  }))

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
    },
    ...crossBrowserProjects
  ]
})
