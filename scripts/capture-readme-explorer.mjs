// Capture the npm explorer for the README in both color schemes and two sizes.
// Run after pnpm build with the example open on a loopback Vite server:
//   pnpm exec vite examples/react/npm-explorer --config examples/react/vite.config.ts
// The page opens with its saved package tree, so no request leaves this computer.
import { chromium, expect } from '@playwright/test'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

const url = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/')
if (
  url.protocol !== 'http:' ||
  !['127.0.0.1', 'localhost'].includes(url.hostname)
)
  throw new Error('Use a local npm explorer URL.')

const sizes = [
  { name: 'npm-explorer', width: 1200, height: 720 },
  { name: 'npm-explorer-compact', width: 390, height: 640 }
]

// Set PLAYWRIGHT_CHROMIUM when the browser is not where Playwright expects it.
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM
})
try {
  for (const colorScheme of ['light', 'dark']) {
    for (const { name, width, height } of sizes) {
      const page = await browser.newPage({
        viewport: { width, height },
        deviceScaleFactor: 2,
        colorScheme,
        reducedMotion: 'reduce'
      })
      await page.route('**/*', (route) =>
        new URL(route.request().url()).origin === url.origin
          ? route.continue()
          : route.abort()
      )
      await page.goto(url.href)
      await expect(
        page.getByRole('heading', { name: /^create-react-app@/ })
      ).toBeVisible()
      await expect(page.locator('canvas').first()).toBeVisible()
      // Two frames after the fonts are ready, the first layout is on screen.
      await page.evaluate(async () => {
        const { document, requestAnimationFrame } = globalThis
        await document.fonts.ready
        for (let frame = 0; frame < 2; frame += 1)
          await new Promise(requestAnimationFrame)
      })
      await page.waitForTimeout(1000)
      await page.screenshot({
        path: fileURLToPath(
          new URL(
            `../.github/media/${name}-${colorScheme}.png`,
            import.meta.url
          )
        )
      })
      await page.close()
    }
  }
} finally {
  await browser.close()
}
