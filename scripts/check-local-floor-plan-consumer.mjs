/* global document, Image */
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { cp, mkdir, readFile } from 'node:fs/promises'
import { log } from 'node:console'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { chromium, expect } from '@playwright/test'
import { build, preview } from 'vite'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const fixture = path.join(root, 'examples/vanilla/local-floor-plan')
const license = path.join(root, 'LICENSE')
const licenseAsset = 'GRAPHORA-LICENSE.txt'
await withPackedConsumer(
  root,
  async ({ consumer, run }) => {
    for (const file of [
      'index.html',
      'main.ts',
      'plan.ts',
      'style.css',
      'ground.svg',
      'upper.svg'
    ])
      await cp(path.join(fixture, file), path.join(consumer, file))
    const publicDir = path.join(consumer, 'public')
    await mkdir(publicDir)
    await cp(license, path.join(publicDir, licenseAsset))
    run(
      'pnpm',
      [
        'exec',
        'tsc',
        '--noEmit',
        '--strict',
        '--skipLibCheck',
        '--target',
        'ES2022',
        '--module',
        'ESNext',
        '--moduleResolution',
        'Bundler',
        'main.ts'
      ],
      consumer
    )
    await build({
      root: consumer,
      configFile: false,
      base: './',
      logLevel: 'warn',
      build: { assetsInlineLimit: 0 }
    })
    const server = await preview({
      root: consumer,
      configFile: false,
      preview: { host: '127.0.0.1', port: 0 },
      logLevel: 'warn'
    })
    try {
      const origin = 'http://127.0.0.1:' + server.httpServer.address().port
      const response = await globalThis.fetch(new URL(licenseAsset, origin))
      assert.equal(response.status, 200, 'Vite serves the public license asset')
      assert.deepEqual(
        Buffer.from(await response.arrayBuffer()),
        await readFile(license),
        'The production license asset matches the complete repository license'
      )
      log(
        `Production preview serves the complete ${licenseAsset} byte for byte.`
      )
      const browser = await chromium.launch()
      try {
        for (const [width, dpr] of [
          [1000, 1],
          [320, 2]
        ]) {
          const page = await browser.newPage({
            viewport: { width, height: 800 },
            deviceScaleFactor: dpr,
            hasTouch: dpr === 2
          })
          try {
            await verify(page, origin, width, dpr)
          } finally {
            await page.close()
          }
        }
      } finally {
        await browser.close()
      }
    } finally {
      server.httpServer.closeAllConnections()
      await new Promise((resolve) => server.httpServer.close(resolve))
    }
  },
  {
    consumerDependencies: [
      '@graphspotlight/core',
      '@graphspotlight/renderer',
      '@graphspotlight/layouts',
      '@graphspotlight/engine',
      'typescript'
    ]
  }
)

async function verify(page, origin, width, dpr) {
  const faults = []
  page.on('pageerror', (error) => faults.push(error.message))
  await page.route('**/*', (route) => {
    if (new URL(route.request().url()).origin === origin)
      return route.continue()
    faults.push(route.request().url())
    return route.abort()
  })
  await page.goto(origin)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const floor = page.getByRole('combobox', { name: 'Floor' })
  const status = page.getByRole('status')
  const scene = page.locator('#scene')
  const canvas = scene.locator('canvas')
  const png = button('Download view as PNG')
  const magnify = button('Magnify view')
  await expect(png).toBeEnabled()
  await scene.scrollIntoViewIfNeeded()
  const box = await scene.boundingBox()
  const fit = Math.min((box.width - 24) / 240, (box.height - 24) / 144)
  function point(x, y, zoom = 1) {
    return {
      x: box.width / 2 + x * fit * zoom,
      y: box.height / 2 + y * fit * zoom
    }
  }
  async function pixel(x, y, zoom = 1) {
    return canvas.evaluate(
      (c, p) => {
        const data = c
          .getContext('2d')
          .getImageData(
            Math.floor((p.x * c.width) / c.clientWidth),
            Math.floor((p.y * c.height) / c.clientHeight),
            1,
            1
          ).data
        return Array.from(data).slice(0, 3)
      },
      point(x, y, zoom)
    )
  }
  async function pick(x, y, zoom = 1) {
    const position = point(x, y, zoom)
    if (dpr === 2) await canvas.tap({ position })
    else await canvas.click({ position })
  }
  await expect
    .poll(() => canvas.evaluate((c) => c.width / c.clientWidth))
    .toBeCloseTo(dpr, 1)
  await expect.poll(() => pixel(-20, 30)).toEqual([222, 238, 232])
  for (const [x, y] of [
    [-100, 50],
    [100, -50]
  ])
    expect(await pixel(x, y)).toEqual([176, 56, 80])
  await pick(-60, -20)
  await expect(status).toContainText('Inlet sensor (inlet)')
  await pick(-100, 50)
  await expect(status).toContainText('Inlet sensor (inlet)')
  await magnify.press('Enter')
  await expect(magnify).toHaveAttribute('aria-pressed', 'true')
  for (const [x, y] of [
    [-100, 50],
    [100, -50]
  ])
    await expect.poll(() => pixel(x, y, 1.25)).toEqual([176, 56, 80])
  await floor.focus()
  await page.keyboard.press('ArrowDown')
  await expect(floor).toHaveValue('upper')
  await expect(status).toContainText(
    'Inlet sensor (inlet) · Ground floor. Outside this view.'
  )
  await expect.poll(() => pixel(-20, 30, 1.25)).toEqual([243, 230, 214])
  await pick(-60, -20, 1.25)
  await expect(status).toContainText('Studio fan (fan)')
  const pending = page.waitForEvent('download')
  await png.click()
  const download = await pending
  assert.equal(download.suggestedFilename(), 'workshop-upper.png')
  const bytes = await readFile(await download.path())
  const samples = await page.evaluate(
    async ({ src, samplePoints, width, height }) => {
      const image = new Image()
      image.src = src
      await image.decode()
      const buffer = document.createElement('canvas')
      buffer.width = image.width
      buffer.height = image.height
      const ctx = buffer.getContext('2d')
      ctx.drawImage(image, 0, 0)
      return samplePoints.map((p) =>
        Array.from(
          ctx.getImageData(
            Math.floor((p.x * image.width) / width),
            Math.floor((p.y * image.height) / height),
            1,
            1
          ).data
        ).slice(0, 3)
      )
    },
    {
      src: 'data:image/png;base64,' + bytes.toString('base64'),
      samplePoints: [
        point(-20, 30, 1.25),
        point(-100, 50, 1.25),
        point(60, 10, 1.25)
      ],
      width: box.width,
      height: box.height
    }
  )
  assert.deepEqual(samples, [
    [243, 230, 214],
    [176, 56, 80],
    [22, 77, 122]
  ])
  await button('Show network topology').press('Enter')
  await expect(floor).toBeDisabled()
  await expect(status).toContainText(
    'Studio fan (fan) · Upper floor. Visible in this view.'
  )
  await expect.poll(() => pixel(-100, 50, 1.25)).toEqual([255, 255, 255])
  await pick(0, 36, 1.25)
  await expect(status).toContainText(
    'Spare sensor (spare) · Location missing. Visible in this view.'
  )
  await button('Return to upper floor').press('Enter')
  await expect(status).toContainText(
    'Spare sensor (spare) · Location missing. Outside this view.'
  )
  await button('Return meter').press('Enter')
  await expect(status).toContainText(
    'Return meter (meter) · Outside the 20 × 10 m plan.'
  )
  await expect(button('Return meter')).toHaveAttribute('aria-pressed', 'true')
  assert.deepEqual(
    await page.evaluate(() => [
      document.documentElement.clientWidth,
      document.documentElement.scrollWidth
    ]),
    [width, width]
  )
  if (width === 320) {
    await page.route('**/upper-*.svg', (route) => route.abort())
    await page.reload()
    await expect(png).toBeEnabled()
    await floor.selectOption('upper')
    await expect(page.locator('#caption')).toContainText(
      'Floor image unavailable'
    )
    await expect(png).toBeDisabled()
    await button('Studio fan').press('Enter')
    await expect(status).toContainText('Outside this view.')
    await button('Show network topology').press('Enter')
    await expect(png).toBeEnabled()
    await expect(status).toContainText(
      'Studio fan (fan) · Upper floor. Visible in this view.'
    )
  }
  assert.deepEqual(faults, [])
  log(
    `Local floor plan passed at ${width} CSS px, DPR ${dpr}: two plans, controls, picks, selection, return and PNG.`
  )
}
