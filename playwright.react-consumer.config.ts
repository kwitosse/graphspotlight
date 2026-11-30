import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/consumer',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://127.0.0.1:4277',
    trace: 'retain-on-failure'
  }
})
