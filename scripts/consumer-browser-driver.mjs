/* global window, document, getComputedStyle */
import assert from 'node:assert/strict'
import process from 'node:process'
import path from 'node:path'
import { createServer } from 'node:http'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { realpathSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import { createHash } from 'node:crypto'
import { build } from 'vite'
import { chromium } from 'playwright'

const destination = path.resolve(process.argv[2])
const resolutions = {}
const directDependencies = Object.keys(
  JSON.parse(await readFile('package.json', 'utf8')).dependencies
)
assert.ok(!directDependencies.includes('@graphspotlight/adapter-csv'))
assert.throws(() => import.meta.resolve('@graphspotlight/adapter-csv'))
for (const name of [
  '@graphspotlight/core',
  '@graphspotlight/engine',
  '@graphspotlight/renderer',
  '@graphspotlight/layouts',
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
const csp =
  "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; object-src 'none'"
const cases = [],
  assets = {}
const browser = await chromium.launch({ headless: true })
try {
  for (const { base, mode } of [
    { base: '/', mode: 'production' },
    { base: '/consumer/', mode: 'production' },
    { base: '/', mode: 'development' },
    { base: '/consumer/', mode: 'development' }
  ]) {
    const variant = `${base === '/' ? 'root' : 'subpath'}${mode === 'development' ? '-strict-development' : ''}`
    const dist = path.resolve(`dist-${variant}`)
    await build({
      configFile: false,
      mode,
      define: { 'process.env.NODE_ENV': JSON.stringify(mode) },
      root: process.cwd(),
      base,
      publicDir: false,
      build: {
        outDir: dist,
        emptyOutDir: true,
        assetsInlineLimit: 0,
        rollupOptions: {
          input: {
            vanilla: path.resolve('vanilla.html'),
            react: path.resolve('react.html')
          }
        }
      }
    })
    async function hashBuilt(directory) {
      for (const item of await readdir(directory, { withFileTypes: true })) {
        const filename = path.join(directory, item.name)
        if (item.isDirectory()) await hashBuilt(filename)
        else {
          const bytes = await readFile(filename)
          assets[`${variant}/${path.relative(dist, filename)}`] = {
            bytes: bytes.length,
            sha256: createHash('sha256').update(bytes).digest('hex')
          }
        }
      }
    }
    await hashBuilt(dist)
    const server = createServer(async (request, response) => {
      try {
        const url = new URL(request.url, 'http://127.0.0.1')
        assert.ok(url.pathname.startsWith(base))
        const relative = decodeURIComponent(url.pathname.slice(base.length))
        const filename = path.resolve(dist, relative)
        assert.ok(filename.startsWith(dist + path.sep))
        const body = await readFile(filename)
        const type =
          {
            '.js': 'text/javascript',
            '.css': 'text/css',
            '.html': 'text/html',
            '.svg': 'image/svg+xml'
          }[path.extname(filename)] ?? 'application/octet-stream'
        response.writeHead(200, {
          'Content-Type': type,
          'Content-Security-Policy': csp,
          'Cache-Control': 'no-store'
        })
        response.end(body)
      } catch {
        response.writeHead(404)
        response.end('Not found')
      }
    })
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', resolve)
    })
    try {
      const origin = `http://127.0.0.1:${server.address().port}`
      for (const framework of mode === 'development'
        ? ['react']
        : ['vanilla', 'react']) {
        const context = await browser.newContext({
          viewport: { width: 1000, height: 700 },
          deviceScaleFactor: 1
        })
        let page
        try {
          page = await context.newPage()
          const errors = [],
            external = [],
            workers = [],
            responses = []
          page.on('pageerror', (error) => errors.push(error.message))
          page.on('worker', (worker) => workers.push(worker.url()))
          context.on('response', (response) =>
            responses.push({ url: response.url(), status: response.status() })
          )
          await context.route('**/*', (route) => {
            if (new URL(route.request().url()).origin === origin)
              return route.continue()
            external.push(route.request().url())
            return route.abort()
          })
          await page.goto(`${origin}${base}${framework}.html`)
          await page.waitForFunction(() => {
            const value = window.consumerFixture?.read()
            return (
              value?.mounted &&
              value.nodeCount === 3 &&
              value.positions.every(
                (node) =>
                  node.position &&
                  Number.isFinite(node.position.x) &&
                  Number.isFinite(node.position.y)
              )
            )
          })
          await page.locator('canvas').waitFor()
          await page.waitForFunction(() => {
            const canvas = document.querySelector('canvas')
            if (!canvas?.width || !canvas.height) return false
            const bytes = canvas
              .getContext('2d')
              .getImageData(0, 0, canvas.width, canvas.height).data
            let painted = 0
            for (let i = 0; i < bytes.length; i += 4)
              if (
                bytes[i + 3] > 0 &&
                (bytes[i] < 240 || bytes[i + 1] < 240 || bytes[i + 2] < 240) &&
                ++painted > 100
              )
                return true
            return false
          })
          const state = await page.evaluate(() => window.consumerFixture.read())
          const visual = await page.evaluate(() => {
            const canvas = document.querySelector('canvas')
            const image = document.querySelector('img')
            const data = canvas
              .getContext('2d')
              .getImageData(0, 0, canvas.width, canvas.height).data
            let painted = 0
            for (let i = 0; i < data.length; i += 4)
              if (
                data[i + 3] > 0 &&
                (data[i] < 240 || data[i + 1] < 240 || data[i + 2] < 240)
              )
                painted++
            return {
              width: canvas.width,
              height: canvas.height,
              painted,
              css: getComputedStyle(document.querySelector('.graph-surface'))
                .borderTopWidth,
              asset: {
                complete: image.complete,
                naturalWidth: image.naturalWidth,
                src: image.currentSrc
              }
            }
          })
          assert.equal(visual.css, '3px')
          assert.ok(visual.asset.complete && visual.asset.naturalWidth === 24)
          assert.ok(
            visual.width > 0 && visual.height > 0 && visual.painted > 100
          )
          assert.ok(workers.length > 0)
          assert.ok(
            workers.every((url) => url.startsWith(`${origin}${base}assets/`)),
            JSON.stringify(workers)
          )
          assert.ok(
            workers.every((url) =>
              responses.some(
                (response) => response.url === url && response.status === 200
              )
            ),
            JSON.stringify({ workers, responses })
          )
          assert.deepEqual(errors, [])
          assert.deepEqual(external, [])
          const screenshot = `${variant}-${framework}.png`
          await page
            .locator('canvas')
            .screenshot({ path: path.join(destination, screenshot) })
          await page.evaluate(() => window.consumerFixture.dispose())
          const disposed = await page.evaluate(() =>
            window.consumerFixture.read()
          )
          assert.equal(disposed.mounted, false)
          assert.equal(await page.locator('canvas').count(), 0)
          cases.push({
            base,
            mode,
            framework,
            state,
            visual,
            workers,
            responses,
            errors,
            external,
            screenshot,
            disposed
          })
        } catch (error) {
          try {
            await page.screenshot({
              path: path.join(
                destination,
                `${variant}-${framework}-failure.png`
              )
            })
            await writeFile(
              path.join(destination, `${variant}-${framework}-failure.json`),
              JSON.stringify(
                {
                  error: String(error),
                  state: await page.evaluate(
                    () => window.consumerFixture?.read() ?? null
                  )
                },
                null,
                2
              ) + '\n'
            )
          } catch {
            /* Preserve the original browser/assertion error. */
          }
          throw error
        } finally {
          await context.close()
        }
      }
    } finally {
      await new Promise((resolve) => server.close(resolve))
    }
  }
  await writeFile(
    path.join(destination, 'matrix.json'),
    JSON.stringify(
      {
        browser: browser.version(),
        csp,
        resolutions,
        directDependencies,
        assets,
        cases
      },
      null,
      2
    ) + '\n'
  )
} catch (error) {
  await writeFile(
    path.join(destination, 'matrix.json'),
    JSON.stringify(
      {
        status: 'failed',
        error: String(error),
        browser: browser.version(),
        csp,
        resolutions,
        directDependencies,
        assets,
        cases
      },
      null,
      2
    ) + '\n'
  )
  throw error
} finally {
  await browser.close()
}
