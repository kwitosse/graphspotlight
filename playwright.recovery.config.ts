import { defineConfig, devices } from '@playwright/test'

const port = Number(process.env.GRAPHORA_RECOVERY_PORT ?? 4196)
const directory = process.env.GRAPHORA_RECOVERY_ROOT ?? 'dist/site'
if (!/^[a-zA-Z0-9_./-]+$/.test(directory))
  throw new Error('Recovery fixture directory must be a simple local path')
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new Error('Invalid recovery fixture port')

export default defineConfig({
  testDir: './tests/recovery',
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure'
  },
  webServer: {
    command: `python3 tests/fixtures/recovery-server.py --directory ${directory} --port ${String(port)}`,
    url: `http://127.0.0.1:${port}/docs/404.html`,
    reuseExistingServer: false
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }]
})
