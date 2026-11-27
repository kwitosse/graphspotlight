import { defineConfig, devices } from '@playwright/test'

// Browser checks for the optional WebGL renderer (ADR 0074). The comparison
// page is a diagnostic build outside the published site, so it is served from
// dist/examples: run `pnpm test:e2e:renderer-webgl`.
const port = Number(process.env.GRAPHORA_RENDERER_WEBGL_PORT ?? 4197)

export default defineConfig({
  testDir: './tests/renderer-webgl-e2e',
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  timeout: 60_000,
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure'
  },
  webServer: {
    command: `pnpm exec vite dist/examples --host 127.0.0.1 --port ${String(port)} --strictPort`,
    url: `http://127.0.0.1:${port}/performance/renderer-comparison/`,
    reuseExistingServer: false,
    timeout: 60_000
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }]
})
