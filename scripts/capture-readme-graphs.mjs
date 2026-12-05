// Capture the README stills from the assembled site, using its actual demo UI.
import { chromium, expect } from '@playwright/test'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:4173')
if (
  origin.protocol !== 'http:' ||
  !['localhost', '127.0.0.1'].includes(origin.hostname)
)
  throw new Error('Use a local preview URL.')

const browser = await chromium.launch()
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    colorScheme: 'light',
    reducedMotion: 'reduce'
  })
  await context.route('**/*', (route) =>
    new URL(route.request().url()).origin === origin.origin
      ? route.continue()
      : route.abort()
  )
  const page = await context.newPage()

  await page.goto(new URL('/vanilla/waterpipe/', origin).href)
  const waterpipe = page.locator('#graph')
  await expect(waterpipe.locator('canvas')).toBeVisible()
  await page.locator('#link').selectOption('wan')
  await page.locator('#utilization').fill('55')
  await page.locator('#show-backup').uncheck()
  const selected = waterpipe.locator('.badges [data-edge="wan"][data-selected]')
  await expect(selected).toBeVisible()
  await expect(selected).toHaveText('55%')
  await expect(
    waterpipe.locator('.badges [data-edge="secondary"]')
  ).toBeHidden()
  await waterpipe.scrollIntoViewIfNeeded()
  const badge = await selected.boundingBox()
  if (!badge) throw new Error('The selected utilization badge is absent.')
  await capture(waterpipe, '../docs/assets/readme-waterpipe.png', {
    top: Math.round(badge.y + badge.height / 2 - 62),
    height: 110
  })

  await page.goto(new URL('/gallery/', origin).href)
  const commerce = page.locator('#hero-graph')
  await expect(commerce).toHaveAttribute('data-ready', 'true')
  await page.getByLabel('Inspect a service').selectOption('checkout')
  const details = page.locator('#service-detail')
  await expect(details.getByRole('heading')).toHaveText('Checkout')
  await expect(details).toContainText('Orders · Inventory · Payments')
  await commerce.scrollIntoViewIfNeeded()
  const map = await commerce.boundingBox()
  if (!map) throw new Error('The commerce map is absent.')
  await capture(commerce, '../.github/media/commerce-map.png', {
    top: Math.ceil(map.y) + 18,
    height: Math.floor(map.height) - 36
  })

  async function capture(surface, relativePath, { top, height }) {
    const box = await surface.boundingBox()
    if (!box || top < box.y || top + height > box.y + box.height)
      throw new Error(`The crop escapes the graph surface: ${relativePath}`)
    const left = Math.ceil(box.x)
    await page.screenshot({
      path: fileURLToPath(new URL(relativePath, import.meta.url)),
      clip: {
        x: left,
        y: top,
        width: Math.floor(box.x + box.width) - left,
        height
      },
      animations: 'disabled'
    })
  }
} finally {
  await browser.close()
}
