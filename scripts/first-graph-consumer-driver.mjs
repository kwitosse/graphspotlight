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
  for (const { framework, mode, lesson = 'first-graph' } of [
    { framework: 'vanilla', mode: 'production' },
    { framework: 'react', mode: 'production' },
    { framework: 'react', mode: 'development' },
    { framework: 'vanilla', mode: 'production', lesson: 'quick-start' },
    { framework: 'react', mode: 'production', lesson: 'quick-start' }
  ]) {
    // Separate roots preserve the exact HTML entry, without rewriting it.
    const root = path.resolve(`examples/${framework}/${lesson}`)
    const variant = `${framework}-${mode}-${lesson}`
    const entry =
      mode === 'development' ? 'index.development.html' : 'index.html'
    const dist = path.resolve(`dist-${variant}`)
    await build({
      configFile: false,
      root,
      publicDir: false,
      base: './',
      mode,
      define: { 'process.env.NODE_ENV': JSON.stringify(mode) },
      build: {
        outDir: dist,
        emptyOutDir: true,
        rollupOptions: { input: path.join(root, entry) }
      }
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
    const consoleMessages = []
    page.on('console', (message) =>
      consoleMessages.push({ type: message.type(), text: message.text() })
    )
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
      await page.goto(`${origin}/${entry}`)
      if (lesson === 'quick-start') {
        const canvas = page.locator('canvas')
        const pixels = () => canvas.evaluate((element) => element.toDataURL())
        await page.waitForFunction(
          () =>
            document
              .querySelector('canvas')
              ?.getContext('2d')
              .getImageData(0, 0, 1, 1).data[3] === 255
        )
        const edgePoint = await canvas.evaluate((element) => {
          const { width, height } = element
          const data = element
            .getContext('2d')
            .getImageData(0, 0, width, height).data
          for (let y = Math.floor(height / 4); y < height * 0.75; y++)
            for (let x = Math.floor(width / 4); x < width / 2 - 15; x++) {
              const offset = (y * width + x) * 4
              if (
                data[offset] === 112 &&
                data[offset + 1] === 112 &&
                data[offset + 2] === 105
              )
                return {
                  x: (x * element.clientWidth) / width,
                  y: (y * element.clientHeight) / height
                }
            }
          return null
        })
        assert.ok(edgePoint, 'Gateway → Orders line must be painted')
        await canvas.click({ position: edgePoint })
        const firstClick = await page.locator('#clicked').innerText()
        assert.equal(firstClick, 'Gateway → Orders')
        const selectedColor = () =>
          canvas.evaluate((element, point) => {
            const x = Math.round(
              (point.x * element.width) / element.clientWidth
            )
            const y = Math.round(
              (point.y * element.height) / element.clientHeight
            )
            return Array.from(
              element.getContext('2d').getImageData(x, y, 1, 1).data
            )
          }, edgePoint)
        await page.mouse.move(0, 0)
        await page.waitForFunction(
          () => new Promise(window.requestAnimationFrame)
        )
        const color = await selectedColor()
        assert.deepEqual(color, [124, 58, 237, 255], 'selected edge stroke')
        const before = await pixels()
        await page.getByRole('button', { name: 'Add Payments' }).click()
        await page.waitForFunction(
          (original) =>
            document.querySelector('canvas').toDataURL() !== original,
          before
        )
        assert.equal(
          await page.locator('#updated').innerText(),
          'Payments added.'
        )
        assert.equal(await page.locator('#clicked').innerText(), firstClick)
        assert.deepEqual(
          await selectedColor(),
          color,
          'selection and position survive the update'
        )
        const box = await canvas.boundingBox()
        await canvas.click({
          position: { x: box.width / 2, y: box.height / 2 + 12 }
        })
        assert.equal(
          await page.locator('#clicked').innerText(),
          'Orders → Payments'
        )
        await page.setViewportSize({ width: 390, height: 844 })
        await page.waitForFunction(
          () =>
            document.querySelector('canvas').width ===
            390 * window.devicePixelRatio
        )
        await page.screenshot({ path: path.join(output, `${variant}.png`) })
        await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
        await page.waitForFunction(() => !document.querySelector('canvas'))
        assert.deepEqual(errors, [])
        assert.deepEqual(external, [])
        cases.push({
          framework,
          lesson,
          firstClick,
          updated: true,
          selectionRetained: true,
          resized: true,
          unmounted: true
        })
        continue
      }
      let lifecycleBeforeUnmount = null
      if (mode === 'development') {
        await page.waitForFunction(
          () => window.canonicalLifecycle?.length === 3
        )
        lifecycleBeforeUnmount = await page.evaluate(
          () => window.canonicalLifecycle
        )
        assert.deepEqual(lifecycleBeforeUnmount, ['setup', 'cleanup', 'setup'])
      }
      await page.waitForFunction(() =>
        document
          .querySelector('#status')
          ?.textContent?.startsWith('Loaded 3 services')
      )
      const firstClick = await clickNode('^Node: (gateway|orders|database)$')
      await page.screenshot({
        path: path.join(output, `${variant}-initial.png`)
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
      for (const { records, rejection } of [
        {
          records: {
            services: [{ key: {}, name: 'Bad ID' }],
            dependencies: []
          },
          rejection: 'IDs and endpoints must be strings or finite numbers.'
        },
        {
          records: {
            services: [
              { key: 1, name: 'One' },
              { key: '1', name: 'Duplicate' }
            ],
            dependencies: []
          },
          rejection: 'duplicates existing node id 1 after normalization.'
        },
        {
          records: {
            ...ownRecords,
            dependencies: [{ from: 'my-service', to: 'missing' }]
          },
          rejection:
            'Edge target "missing" does not reference an existing node.'
        }
      ]) {
        // A real canvas click clears the previous node result before each attempt.
        const canvas = await page.locator('canvas').boundingBox()
        await page.mouse.click(canvas.x + 40, canvas.y + 40)
        await page.waitForFunction(
          () =>
            document.querySelector('#clicked')?.textContent ===
            'Canvas: selection cleared.'
        )
        const previousStatus = await page.locator('#status').innerText()
        await load(records)
        await page.waitForFunction(
          ({ previousStatus, rejection }) => {
            const message = document.querySelector('#status')?.textContent
            return (
              message !== previousStatus &&
              message?.startsWith(
                'Could not load data; previous graph kept.'
              ) &&
              message.includes(rejection)
            )
          },
          { previousStatus, rejection }
        )
        const message = await page.locator('#status').innerText()
        // This must transition from Canvas to Node after this rejected load.
        const retainedClick = await clickNode('^Node: my-service$')
        failures.push({
          rejection: message,
          retainedClick,
          freshClickTransition: true
        })
      }
      await load({ services: [], dependencies: [] })
      await page.waitForFunction(() =>
        document
          .querySelector('#status')
          ?.textContent?.startsWith('No services loaded.')
      )
      // The empty state must actually repaint a live canvas, with all previous
      // node/edge/label pixels gone, rather than merely updating the message.
      await page.waitForFunction(() => {
        const canvas = document.querySelector('canvas')
        if (!canvas?.width || !canvas.height) return false
        const pixels = canvas
          .getContext('2d')
          .getImageData(0, 0, canvas.width, canvas.height).data
        for (let i = 0; i < pixels.length; i += 4) {
          if (
            pixels[i] !== 248 ||
            pixels[i + 1] !== 250 ||
            pixels[i + 2] !== 252 ||
            pixels[i + 3] !== 255
          )
            return false
        }
        return true
      })
      await page.screenshot({ path: path.join(output, `${variant}-empty.png`) })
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
      let lifecycleAfterUnmount = null
      if (mode === 'development') {
        lifecycleAfterUnmount = await page.evaluate(
          () => window.canonicalLifecycle
        )
        assert.deepEqual(lifecycleAfterUnmount, [
          'setup',
          'cleanup',
          'setup',
          'cleanup'
        ])
      }
      assert.deepEqual(errors, [])
      assert.deepEqual(external, [])
      cases.push({
        framework,
        mode,
        exactCanonicalProductionSource: mode === 'production',
        lifecycleBeforeUnmount,
        lifecycleAfterUnmount,
        initialNodes: 3,
        firstClick,
        replacementClick: 'Node: my-service',
        failures,
        emptyState: true,
        emptyCanvasOnlyBackgroundPixels: true,
        recoveredAfterEmpty: true,
        actualThemePixels: '#2563eb',
        pagehideRemovedCanvas: true,
        errors,
        external
      })
      await writeFile(
        path.join(output, 'completed-cases.json'),
        JSON.stringify(cases, null, 2) + '\n'
      )
    } catch (error) {
      await writeFile(
        path.join(output, `${variant}-failure.json`),
        JSON.stringify(
          {
            status: 'failed',
            framework,
            mode,
            error: String(error),
            errors,
            consoleMessages,
            completedCases: cases,
            state: await page.evaluate(() => ({
              lifecycle: window.canonicalLifecycle ?? null,
              status: document.querySelector('#status')?.textContent ?? null,
              clicked: document.querySelector('#clicked')?.textContent ?? null,
              canvasCount: document.querySelectorAll('canvas').length,
              html: document.body.innerHTML
            }))
          },
          null,
          2
        ) + '\n'
      )
      await page.screenshot({
        path: path.join(output, `${variant}-failure.png`)
      })
      throw error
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
