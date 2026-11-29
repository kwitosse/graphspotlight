/* global document, window */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { URL } from 'node:url'
import process from 'node:process'
import { chromium } from '@playwright/test'
import { performance } from 'node:perf_hooks'

export async function verify(app, scenario) {
  const dist = path.join(app, 'dist')
  const errors = []
  const server = createServer(async (request, response) => {
    const name =
      new URL(request.url, 'http://127.0.0.1').pathname.slice(1) || 'index.html'
    const file = path.resolve(dist, name)
    try {
      assert.ok(file.startsWith(dist + path.sep))
      const types = {
        '.html': 'text/html',
        '.js': 'text/javascript',
        '.css': 'text/css'
      }
      response.setHeader(
        'Content-Type',
        types[path.extname(file)] ?? 'application/octet-stream'
      )
      response.end(await readFile(file))
    } catch {
      response.writeHead(404).end()
    }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  let browser
  try {
    browser = await chromium.launch({
      executablePath: process.env.GRAPHORA_CHROMIUM_EXECUTABLE
    })
    const page = await browser.newPage({
      viewport: { width: 800, height: 620 },
      deviceScaleFactor: 1
    })
    const origin = 'http://127.0.0.1:' + server.address().port
    await page.route('**/*', (route) => {
      if (new URL(route.request().url()).origin === origin)
        return route.continue()
      errors.push('Unexpected external request')
      return route.abort()
    })
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    await page.goto(origin)
    await page
      .waitForFunction(
        () => {
          const canvas = document.querySelector('canvas')
          return (
            canvas &&
            canvas.getBoundingClientRect().height > 0 &&
            window.graphProbe
          )
        },
        null,
        { timeout: 5000 }
      )
      .catch(() => {
        throw new Error(
          'Missing visible Canvas or public probe. Browser errors: ' +
            errors.join(' | ')
        )
      })
    const pixel = ([x, y]) =>
      page.locator('canvas').evaluate(
        (canvas, point) => {
          const screen = window.graphProbe.point(...point)
          return [
            ...canvas
              .getContext('2d')
              .getImageData(Math.round(screen.x), Math.round(screen.y), 1, 1)
              .data
          ]
        },
        [x, y]
      )
    const started = performance.now()
    while (true) {
      const background = await pixel([-120, 60])
      const nodes = await Promise.all([-180, 0, 180].map((x) => pixel([x, 0])))
      if (
        nodes.every((color) =>
          color.some((channel, i) => channel !== background[i])
        )
      )
        break
      assert.ok(
        performance.now() - started < 4000,
        'All three fixture nodes must paint'
      )
      await page.waitForTimeout(75)
    }
    if (scenario !== 'first') {
      const isFill = (rgba) => rgba.join(',') === '34,211,238,255'
      // A Canvas label can cover the midpoint without hiding the pipe.
      const filled = await Promise.all(
        [-135, -108, -90, -72, -45].map((x) => pixel([x, 0]))
      )
      const empty = await Promise.all(
        [45, 72, 90, 108, 135].map((x) => pixel([x, 0]))
      )
      assert.ok(filled.some(isFill), 'Waterpipe should paint the 72% link')
      assert.ok(
        empty.every((color) => !isFill(color)),
        'The 0% pipe should have no turquoise fill'
      )
      const panel = page.getByRole('complementary', {
        name: 'Dependency details'
      })
      const click = async () => {
        const point = await page.locator('canvas').evaluate((canvas) => {
          const screen = window.graphProbe.point(-90, 0)
          const rect = canvas.getBoundingClientRect()
          return { x: rect.left + screen.x, y: rect.top + screen.y }
        })
        await page.mouse.click(point.x, point.y)
        await panel
          .getByText(/gateway-orders.*72\s*%/is)
          .waitFor({ timeout: 3000 })
        assert.deepEqual(
          await page.evaluate(() => window.graphProbe.selection()),
          ['gateway-orders']
        )
      }
      if (scenario === 'resume')
        await page.evaluate(() => window.graphProbe.setCamera())
      await click()
      if (scenario === 'resume') {
        const before = await page.evaluate(() => window.graphProbe.camera())
        await page
          .getByRole('button', { name: 'Add Payments', exact: true })
          .click()
        await page
          .getByText('Payments added.', { exact: true })
          .waitFor({ timeout: 4000 })
        assert.deepEqual(
          await page.evaluate(() => window.graphProbe.camera()),
          before
        )
        assert.deepEqual(
          await page.evaluate(() => window.graphProbe.selection()),
          ['gateway-orders']
        )
        await panel
          .getByText(/gateway-orders.*72\s*%/is)
          .waitFor({ timeout: 3000 })
        assert.notDeepEqual(
          await pixel([0, 95]),
          await pixel([-120, 60]),
          'Payments must paint'
        )
      }
    }
    assert.deepEqual(errors, [])
  } finally {
    await browser?.close()
    await new Promise((resolve) => server.close(resolve))
  }
}
