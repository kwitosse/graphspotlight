import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './tests',
  workers: 1,
  retries: 0,
  reporter: [
    ['list'],
    ['json', { outputFile: 'test-results/visitor-report.json' }]
  ],
  use: {
    baseURL: 'http://127.0.0.1:4189',
    viewport: { width: 1180, height: 920 },
    launchOptions: {
      args: ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader']
    }
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', deviceScaleFactor: 1 } }
  ],
  webServer: [
    {
      command:
        'pnpm exec vite preview --host 127.0.0.1 --port 4189 --strictPort',
      url: 'http://127.0.0.1:4189/vanilla/',
      reuseExistingServer: false
    },
    {
      command:
        'pnpm exec vite preview --host 127.0.0.1 --port 4190 --strictPort --base /consumer/',
      url: 'http://127.0.0.1:4190/consumer/recipes/vanilla/',
      reuseExistingServer: false
    }
  ]
})
