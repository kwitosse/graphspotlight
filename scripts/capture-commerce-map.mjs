// Recreate the README media against the locally assembled launch page.
import { chromium, expect } from '@playwright/test'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:4173')
if (
  origin.protocol !== 'http:' ||
  !['localhost', '127.0.0.1'].includes(origin.hostname)
)
  throw new Error('Use a local preview URL.')
const media = fileURLToPath(new URL('../.github/media/', import.meta.url))
const scratch = await mkdtemp(path.join(tmpdir(), 'graphspotlight-capture-'))
await mkdir(media, { recursive: true })
const browser = await chromium.launch()
try {
  const viewport = { width: 1280, height: 800 }
  const context = await browser.newContext({
    viewport,
    colorScheme: 'light',
    reducedMotion: 'reduce',
    recordVideo: { dir: scratch, size: viewport }
  })
  await context.route('**/*', (route) =>
    new URL(route.request().url()).origin === origin.origin
      ? route.continue()
      : route.abort()
  )
  const page = await context.newPage()
  const video = page.video()
  await page.goto(origin.href)
  await expect(page.locator('#hero-graph')).toHaveAttribute(
    'data-ready',
    'true'
  )
  const picker = page.getByLabel('Inspect a service')
  const pause = () => page.waitForTimeout(1300)
  await pause()
  await picker.selectOption('checkout')
  await expect(page.locator('#service-detail')).toContainText(
    'Orders · Inventory · Payments'
  )
  await picker.blur()
  await page
    .locator('.hero-visual')
    .screenshot({ path: path.join(media, 'commerce-map.png') })
  await pause()
  const canvas = page.locator('#hero-graph canvas')
  await canvas.hover()
  await page.mouse.wheel(0, -110)
  await pause()
  await page.getByRole('button', { name: 'Fit map' }).click()
  await picker.selectOption('orders')
  await expect(page.locator('#service-detail h2')).toHaveText('Orders')
  await pause()
  await picker.selectOption('')
  await pause()
  await context.close()
  await video.saveAs(path.join(media, 'commerce-map.webm'))
} finally {
  await browser.close()
  await rm(scratch, { recursive: true, force: true })
}
