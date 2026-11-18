/* global document, window, Event */
import assert from 'node:assert/strict'
import path from 'node:path'
import process from 'node:process'
import { realpathSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath, URL } from 'node:url'
import { createServer } from 'node:http'
import { build, version as viteVersion } from 'vite'
import { chromium } from 'playwright'

const output = path.resolve(process.argv[2])
const resolutions = {}
for (const name of [
  '@graphora/core',
  '@graphora/engine',
  '@graphora/interactions',
  '@graphora/layouts',
  '@graphora/renderer',
  '@graphora/react',
  'react',
  'react-dom/client',
  'vite',
  'playwright'
]) {
  const resolved = realpathSync(fileURLToPath(import.meta.resolve(name)))
  assert.ok(resolved.startsWith(`${process.cwd()}/node_modules/`), resolved)
  assert.ok(!resolved.includes('/packages/'), resolved)
  resolutions[name] = resolved
}
const browser = await chromium.launch({ headless: true })
const cases = []
try {
  for (const framework of ['vanilla', 'react']) {
    // Separate roots preserve the exact HTML's /src/main entry, without rewriting it.
    const root = path.resolve(`examples/${framework}/first-graph`)
    const dist = path.resolve(`dist-${framework}`)
    await build({
      configFile: false,
      root,
      publicDir: false,
      base: './',
      build: { outDir: dist, emptyOutDir: true }
    })
    const server = createServer(async (request, response) => {
      try {
        const pathname = new URL(request.url, 'http://127.0.0.1').pathname
        const filename = path.resolve(
          dist,
          '.' + (pathname === '/' ? '/index.html' : pathname)
        )
        assert.ok(filename.startsWith(dist + path.sep))
        response.setHeader(
          'Content-Type',
          {
            '.html': 'text/html',
            '.js': 'text/javascript',
            '.css': 'text/css'
          }[path.extname(filename)] ?? 'application/octet-stream'
        )
        response.end(await readFile(filename))
      } catch {
        response.writeHead(404).end()
      }
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    const page = await browser.newPage({
      viewport: { width: 1000, height: 850 }
    })
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    const origin = `http://127.0.0.1:${server.address().port}`
    const external = []
    await page.route('**/*', (route) => {
      if (new URL(route.request().url()).origin === origin)
        return route.continue()
      external.push(route.request().url())
      return route.abort()
    })
    // Find a rendered node by its actual theme color, then use real pointer input.
    async function nodePoint() {
      await page.waitForFunction(() => {
        const canvas = document.querySelector('canvas')
        if (!canvas?.width) return false
        const data = canvas
          .getContext('2d')
          .getImageData(0, 0, canvas.width, canvas.height).data
        for (let i = 0; i < data.length; i += 4)
          if (data[i] === 37 && data[i + 1] === 99 && data[i + 2] === 235)
            return true
        return false
      })
      return page.locator('canvas').evaluate((canvas) => {
        const { width, height } = canvas
        const data = canvas
          .getContext('2d')
          .getImageData(0, 0, width, height).data
        const rect = canvas.getBoundingClientRect()
        for (let y = 0; y < height; y++)
          for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 4
            if (data[i] === 37 && data[i + 1] === 99 && data[i + 2] === 235)
              return {
                x: rect.left + (x * rect.width) / width,
                y: rect.top + ((y + 8) * rect.height) / height
              }
          }
      })
    }
    async function clickNode(expected) {
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            window.requestAnimationFrame(() =>
              window.requestAnimationFrame(resolve)
            )
          )
      )
      const point = await nodePoint()
      await page.mouse.click(point.x, point.y)
      await page.waitForFunction(
        (value) =>
          document.querySelector('#clicked')?.textContent?.match(value),
        expected
      )
      return page.locator('#clicked').innerText()
    }
    async function load(records) {
      await page.locator('#records').fill(JSON.stringify(records))
      await page.getByRole('button', { name: 'Load records' }).click()
    }
    try {
      await page.goto(origin)
      await page.waitForFunction(() =>
        document
          .querySelector('#status')
          ?.textContent?.startsWith('Loaded 3 services')
      )
      const firstClick = await clickNode('^Node: (gateway|orders|database)$')
      await page.screenshot({
        path: path.join(output, `${framework}-initial.png`)
      })
      const ownRecords = {
        services: [{ key: 'my-service', name: 'My Service' }],
        dependencies: []
      }
      await load(ownRecords)
      await page.waitForFunction(() =>
        document
          .querySelector('#status')
          ?.textContent?.startsWith('Loaded 1 services')
      )
      await clickNode('^Node: my-service$')
      const failures = []
      for (const records of [
        { services: [{ key: {}, name: 'Bad ID' }], dependencies: [] },
        {
          services: [
            { key: 1, name: 'One' },
            { key: '1', name: 'Duplicate' }
          ],
          dependencies: []
        },
        { ...ownRecords, dependencies: [{ from: 'my-service', to: 'missing' }] }
      ]) {
        await load(records)
        await page.waitForFunction(() =>
          document
            .querySelector('#status')
            ?.textContent?.startsWith(
              'Could not load data; previous graph kept.'
            )
        )
        failures.push(await page.locator('#status').innerText())
        await clickNode('^Node: my-service$')
      }
      await load({ services: [], dependencies: [] })
      await page.waitForFunction(() =>
        document
          .querySelector('#status')
          ?.textContent?.startsWith('No services loaded.')
      )
      await page.mouse.click(
        40,
        (await page.locator('canvas').boundingBox()).y + 40
      )
      await page.waitForFunction(
        () =>
          document.querySelector('#clicked')?.textContent ===
          'Canvas: selection cleared.'
      )
      await load(ownRecords)
      await clickNode('^Node: my-service$')
      await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
      await page.waitForFunction(
        () => document.querySelectorAll('canvas').length === 0
      )
      assert.deepEqual(errors, [])
      assert.deepEqual(external, [])
      cases.push({
        framework,
        initialNodes: 3,
        firstClick,
        replacementClick: 'Node: my-service',
        failures,
        emptyState: true,
        recoveredAfterEmpty: true,
        actualThemePixels: '#2563eb',
        pagehideRemovedCanvas: true,
        errors,
        external
      })
    } finally {
      await page.close()
      await new Promise((resolve) => server.close(resolve))
    }
  }
  await writeFile(
    path.join(output, 'browser.json'),
    JSON.stringify(
      {
        browser: await browser.version(),
        vite: viteVersion,
        resolutions,
        cases
      },
      null,
      2
    ) + '\n'
  )
} finally {
  await browser.close()
}
