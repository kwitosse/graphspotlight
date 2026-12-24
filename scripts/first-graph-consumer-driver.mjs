/* global document, window, Event */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import path from 'node:path'
import process from 'node:process'
import { realpathSync } from 'node:fs'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath, URL } from 'node:url'
import { createServer } from 'node:http'
import { build, version as viteVersion } from 'vite'
import { chromium } from 'playwright'

const output = path.resolve(process.argv[2])
const measureStartup = process.argv[3] === '--measure-startup'
const firstGraphFill = '#3455ef'
const firstGraphRGB = firstGraphFill
  .slice(1)
  .match(/../g)
  .map((channel) => Number.parseInt(channel, 16))

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

async function emittedFiles(dist) {
  const assets = {}
  const entries = await readdir(dist, { recursive: true, withFileTypes: true })
  for (const entry of entries.filter((file) => file.isFile())) {
    const filename = path.join(entry.parentPath, entry.name)
    const bytes = await readFile(filename)
    assets[path.relative(dist, filename).split(path.sep).join('/')] = {
      bytes: bytes.length,
      sha256: sha256(bytes)
    }
  }
  return assets
}

function moduleIdentity(id) {
  const virtual = id.startsWith('\0')
  const [filename, qualifier, extra] = (virtual ? id.slice(1) : id).split('?')
  assert.ok(
    extra === undefined && (!qualifier || /^[\w-]+$/.test(qualifier)),
    'Unexpected Rollup module qualifier'
  )
  const file = (
    path.isAbsolute(filename)
      ? path.relative(process.cwd(), filename)
      : filename
  )
    .split(path.sep)
    .join('/')
  assert.ok(
    /^[\w@.-]+(?:\/[\w@.-]+)*$/.test(file) && !file.split('/').includes('..'),
    'Rollup module identity must be local to the installed consumer or virtual'
  )
  const local = {
    file,
    ...(virtual && { virtual }),
    ...(qualifier && { qualifier })
  }
  const installedPath = file.split(/(?:^|\/)node_modules\//).at(-1)
  if (installedPath === file) return local
  const installedModule = /^((?:@[^/]+\/)?[^/]+)\/(.+)$/.exec(installedPath)
  assert.ok(installedModule, 'Expected a package-relative Rollup module path')
  const [, packageName, subpath] = installedModule
  return { ...local, package: packageName, subpath }
}

function rollupModules(buildResult, assets, requests, draw) {
  assert.ok(Array.isArray(buildResult.output), 'Expected one Rollup output')
  const responses = new Map(
    requests.map((response) => [response.file, response])
  )
  const chunks = buildResult.output
    .filter((item) => item.type === 'chunk')
    .map((chunk) => {
      const {
        fileName: file,
        code,
        imports,
        dynamicImports,
        referencedFiles,
        isEntry,
        modules
      } = chunk
      assert.ok(
        Object.hasOwn(assets, file),
        `Rollup chunk missing from emitted files: ${file}`
      )
      assert.equal(
        sha256(code),
        assets[file].sha256,
        `Rollup and on-disk chunk ${file}`
      )
      assert.ok(
        [...imports, ...dynamicImports, ...referencedFiles].every(
          (dependency) => Object.hasOwn(assets, dependency)
        ),
        `Rollup dependencies must be emitted assets: ${file}`
      )
      const response = responses.get(file)
      return {
        file,
        sha256: assets[file].sha256,
        isEntry,
        imports,
        dynamicImports,
        referencedFiles,
        completedByObservedCanvasEdge:
          response !== undefined && response.responseEnd <= draw,
        completedByObservedSuccessfulAction: response !== undefined,
        modules: Object.keys(modules)
          .sort()
          .filter((id) => modules[id].renderedLength > 0)
          .map((id) => ({
            ...moduleIdentity(id),
            renderedExports: modules[id].renderedExports
          }))
      }
    })
  const files = new Set(chunks.map(({ file }) => file))
  return {
    chunks,
    requestedJavaScriptWithoutChunkMetadata: requests
      .map(({ file }) => file)
      .filter((file) => /\.[cm]?js$/.test(file) && !files.has(file))
  }
}

async function startupPayload({
  buildResult,
  page,
  origin,
  entry,
  assets,
  responses,
  draw,
  action
}) {
  assert.ok(
    draw > 0 && draw <= action,
    'Canvas and interaction observation order'
  )
  const timings = await page.evaluate(() =>
    [
      ...window.performance.getEntriesByType('navigation'),
      ...window.performance.getEntriesByType('resource')
    ].map((timing) => ({
      name: timing.name,
      initiatorType: timing.initiatorType,
      startTime: timing.startTime,
      responseEnd: timing.responseEnd,
      transferSize: timing.transferSize,
      encodedBodySize: timing.encodedBodySize,
      decodedBodySize: timing.decodedBodySize
    }))
  )
  const requests = []
  for (const { name, ...timing } of timings) {
    if (timing.responseEnd > action) continue
    assert.ok(timing.responseEnd > 0, `Completed timing: ${name}`)
    const url = new URL(name)
    const file = url.pathname.slice(1)
    assert.equal(
      url.href,
      `${origin}/${file}`,
      `Exact local asset URL: ${name}`
    )
    assert.ok(Object.hasOwn(assets, file), `Emitted asset missing: ${file}`)
    const asset = assets[file]
    const matches = responses.get(name) ?? []
    assert.equal(matches.length, 1, `One browser response for ${file}`)
    const [response] = matches
    assert.equal(response.request().method(), 'GET', file)
    assert.equal(response.status(), 200, file)
    assert.equal(await response.headerValue('content-encoding'), null, file)
    const body = await response.body()
    assert.equal(body.length, asset.bytes, file)
    assert.equal(sha256(body), asset.sha256, file)
    assert.equal(timing.encodedBodySize, asset.bytes, file)
    assert.equal(timing.decodedBodySize, asset.bytes, file)
    assert.ok(timing.transferSize >= asset.bytes, `Cold transfer size: ${file}`)
    requests.push({ file, status: response.status(), ...timing })
  }
  const at = (cutoffMs) => {
    const completed = requests.filter(
      ({ responseEnd }) => responseEnd <= cutoffMs
    )
    return {
      cutoffMs,
      requests: completed.length,
      rawBodyBytes: completed.reduce(
        (sum, { decodedBodySize }) => sum + decodedBodySize,
        0
      ),
      browserTransferSizeBytes: completed.reduce(
        (sum, { transferSize }) => sum + transferSize,
        0
      )
    }
  }
  const byDraw = requests.filter(({ responseEnd }) => responseEnd <= draw)
  assert.ok(
    byDraw.some(({ file }) => file === entry),
    'Navigation HTML before draw'
  )
  assert.ok(
    byDraw.some(({ file }) => path.extname(file) === '.js'),
    'JavaScript before draw'
  )
  assert.ok(
    byDraw.some(({ file }) => path.extname(file) === '.css'),
    'CSS before draw'
  )
  return {
    assets,
    requests,
    rollup: rollupModules(buildResult, assets, requests, draw),
    observedCanvasEdge: at(draw),
    observedSuccessfulAction: at(action)
  }
}

const resolutions = {}
for (const name of [
  '@graphspotlight/core',
  '@graphspotlight/engine',
  '@graphspotlight/interactions',
  '@graphspotlight/layouts',
  '@graphspotlight/renderer',
  '@graphspotlight/react',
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
  const variants = [
    { framework: 'vanilla', mode: 'production' },
    { framework: 'react', mode: 'production' },
    { framework: 'react', mode: 'development' },
    { framework: 'vanilla', mode: 'production', lesson: 'quick-start' },
    { framework: 'react', mode: 'production', lesson: 'quick-start' }
  ]
  for (const { framework, mode, lesson = 'first-graph' } of variants) {
    if (measureStartup && lesson !== 'quick-start') continue
    // Separate roots preserve the exact HTML entry, without rewriting it.
    const root = path.resolve(`examples/${framework}/${lesson}`)
    const variant = `${framework}-${mode}-${lesson}`
    const entry =
      mode === 'development' ? 'index.development.html' : 'index.html'
    const dist = path.resolve(`dist-${variant}`)
    const buildResult = await build({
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
    const assets = measureStartup ? await emittedFiles(dist) : null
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
        if (measureStartup) response.setHeader('Cache-Control', 'no-store')
        response.end(await readFile(filename))
      } catch {
        response.writeHead(404).end()
      }
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    const page = await browser.newPage({
      viewport: { width: 1000, height: 850 },
      ...(measureStartup && { serviceWorkers: 'block' })
    })
    const errors = []
    const consoleMessages = []
    page.on('console', (message) =>
      consoleMessages.push({ type: message.type(), text: message.text() })
    )
    page.on('pageerror', (error) => errors.push(error.message))
    const origin = `http://127.0.0.1:${server.address().port}`
    const external = []
    const responses = new Map()
    if (measureStartup) {
      page.on('response', (response) => {
        const url = response.url()
        const items = responses.get(url) ?? []
        items.push(response)
        responses.set(url, items)
      })
    }
    await page.route('**/*', (route) => {
      if (new URL(route.request().url()).origin === origin)
        return route.continue()
      external.push(route.request().url())
      return route.abort()
    })
    // Find a rendered node by its actual theme color, then use real pointer input.
    async function nodePoint() {
      await page.waitForFunction(([red, green, blue]) => {
        const canvas = document.querySelector('canvas')
        if (!canvas?.width) return false
        const data = canvas
          .getContext('2d')
          .getImageData(0, 0, canvas.width, canvas.height).data
        for (let i = 0; i < data.length; i += 4)
          if (data[i] === red && data[i + 1] === green && data[i + 2] === blue)
            return true
        return false
      }, firstGraphRGB)
      return page.locator('canvas').evaluate((canvas, [red, green, blue]) => {
        const { width, height } = canvas
        const data = canvas
          .getContext('2d')
          .getImageData(0, 0, width, height).data
        const rect = canvas.getBoundingClientRect()
        for (let y = 0; y < height; y++)
          for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 4
            if (
              data[i] === red &&
              data[i + 1] === green &&
              data[i + 2] === blue
            )
              return {
                x: rect.left + (x * rect.width) / width,
                y: rect.top + ((y + 8) * rect.height) / height
              }
          }
      }, firstGraphRGB)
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
      await page.goto(`${origin}/${entry}`, {
        waitUntil: measureStartup ? 'commit' : 'load'
      })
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
        const edgePoint = await canvas.evaluate((element, measure) => {
          const { width, height } = element
          const data = element
            .getContext('2d')
            .getImageData(0, 0, width, height).data
          for (let y = Math.floor(height / 4); y < height * 0.75; y++)
            for (let x = Math.floor(width / 4); x < width / 2 - 15; x++) {
              const offset = (y * width + x) * 4
              if (
                data[offset] === 83 &&
                data[offset + 1] === 101 &&
                data[offset + 2] === 134
              )
                return {
                  x: (x * element.clientWidth) / width,
                  y: (y * element.clientHeight) / height,
                  ...(measure && { observedMs: window.performance.now() })
                }
            }
          return null
        }, measureStartup)
        assert.ok(edgePoint, 'Gateway → Orders line must be painted')
        await canvas.click({ position: { x: edgePoint.x, y: edgePoint.y } })
        const clicked = page.locator('#clicked')
        const action = measureStartup
          ? await clicked.evaluate((element) => ({
              text: element.innerText,
              observedMs: window.performance.now()
            }))
          : null
        const firstClick = action?.text ?? (await clicked.innerText())
        assert.equal(firstClick, 'Gateway → Orders')
        const gatewayButton = page.getByRole('button', {
          name: 'Inspect Gateway → Orders'
        })
        assert.equal(await gatewayButton.getAttribute('aria-pressed'), 'true')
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
        // The selection color fades in.
        await page.waitForTimeout(300)
        const color = await selectedColor()
        assert.deepEqual(color, [109, 40, 217, 255], 'selected edge stroke')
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
        const paymentsButton = page.getByRole('button', {
          name: 'Inspect Orders → Payments'
        })
        assert.equal(await gatewayButton.getAttribute('aria-pressed'), 'false')
        assert.equal(await paymentsButton.getAttribute('aria-pressed'), 'true')
        await page.setViewportSize({ width: 390, height: 844 })
        await page.waitForFunction(
          () =>
            document.querySelector('canvas').width ===
            390 * window.devicePixelRatio
        )
        await page.screenshot({ path: path.join(output, `${variant}.png`) })
        const startup = measureStartup
          ? await startupPayload({
              buildResult,
              page,
              origin,
              entry,
              assets,
              responses,
              draw: edgePoint.observedMs,
              action: action.observedMs
            })
          : null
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
          unmounted: true,
          ...(startup && { startup })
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
            pixels[i + 2] !== 255 ||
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
        actualThemePixels: firstGraphFill,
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
        ...(measureStartup && {
          startupMeasurement: {
            cache:
              'Fresh page with Playwright routing and Cache-Control: no-store; service workers blocked.',
            network:
              'Unthrottled loopback and uncompressed responses. Browser transferSize is reported separately from verified response body bytes.',
            sampling:
              'One navigation per production example. Times use navigation-relative observations from Canvas pixel readback and a real click result. Probe and Playwright delays are included. Resource counts cover completed navigation/resource timing entries by each observation.',
            modules:
              'Rollup lists modules with nonzero rendered length before final Vite minification. Chunk hashes match emitted files, with separate flags for verified document responses. Module presence does not measure per-module bytes or execution. Worker assets without chunk metadata cannot be attributed here.',
            scope:
              'Vanilla and React are separate recipes and baselines. Warm cache, parse/eval, Worker paths, optional imports, field timing and performance thresholds are outside this run.'
          }
        }),
        cases
      },
      null,
      2
    ) + '\n'
  )
} finally {
  await browser.close()
}
