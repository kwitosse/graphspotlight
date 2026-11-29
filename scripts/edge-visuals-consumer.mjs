/* global document, window, Image */
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import console from 'node:console'
import { createServer } from 'node:http'
import { cp, mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import process from 'node:process'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { build } from 'vite'
import { chromium } from '@playwright/test'
import { withPackedConsumer } from './packed-consumer.mjs'

const repo = fileURLToPath(new URL('..', import.meta.url))
const source = fileURLToPath(
  new URL('./consumer-fixtures/edge-visuals/', import.meta.url)
)
const output = path.resolve(process.argv[2] ?? '/tmp/graphora-edge-visuals')
const waterpipeFill = [34, 211, 238, 255]
await mkdir(output, { recursive: true })
const results = []
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.GRAPHORA_CHROMIUM_EXECUTABLE
})
try {
  await withPackedConsumer(
    repo,
    async ({ consumer, run, artifacts, installation }) => {
      const fixture = path.join(consumer, 'fixture')
      await cp(source, fixture, { recursive: true })
      run(
        process.execPath,
        [
          'node_modules/typescript/bin/tsc',
          '--strict',
          '--skipLibCheck',
          '--noEmit',
          '--target',
          'ES2022',
          '--module',
          'ESNext',
          '--moduleResolution',
          'Bundler',
          '--jsx',
          'react-jsx',
          'fixture/vanilla.ts',
          'fixture/react.tsx'
        ],
        consumer
      )
      const resolutions = {}
      for (const name of ['renderer', 'react', 'engine', 'interactions']) {
        const installed = await realpath(
          path.join(consumer, 'node_modules/@graphora', name)
        )
        assert.ok(installed.startsWith(consumer + '/node_modules/'))
        resolutions[name] = installed
      }
      const dist = path.join(consumer, 'dist')
      await build({
        root: fixture,
        configFile: false,
        build: {
          outDir: dist,
          emptyOutDir: true,
          rollupOptions: {
            input: ['react', 'vanilla'].map((id) =>
              path.join(fixture, id + '.html')
            )
          }
        }
      })
      const server = createServer(async (request, response) => {
        const pathname = new URL(request.url, 'http://localhost').pathname
        const file = path.join(dist, pathname)
        try {
          assert.ok(file.startsWith(dist + path.sep))
          response.setHeader(
            'Content-Type',
            pathname.endsWith('.html')
              ? 'text/html'
              : pathname.endsWith('.css')
                ? 'text/css'
                : 'text/javascript'
          )
          response.end(await readFile(file))
        } catch {
          response.writeHead(404).end()
        }
      })
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
      try {
        for (const variant of ['vanilla', 'react', 'react-preset']) {
          const framework = variant.split('-')[0]
          const page = await browser.newPage({
            viewport: { width: 875, height: 690 },
            deviceScaleFactor: 1
          })
          const errors = []
          page.on('pageerror', (error) => errors.push(error.message))
          page.on('console', (message) => {
            if (message.type() === 'error' && !message.text().includes('404'))
              errors.push(message.text())
          })
          try {
            const query =
              variant === 'react-preset'
                ? '?preset&accessor'
                : variant === 'react'
                  ? '?accessor'
                  : ''
            await page.goto(
              'http://127.0.0.1:' +
                server.address().port +
                '/' +
                framework +
                '.html' +
                query
            )
            try {
              await page.waitForFunction(
                () => {
                  const c = document.querySelector('canvas')
                  return (
                    c?.width === 800 &&
                    c.getContext('2d').getImageData(400, 240, 1, 1).data[1] >
                      195
                  )
                },
                undefined,
                { timeout: 5000 }
              )
            } catch (error) {
              console.error(
                variant,
                errors,
                await page.evaluate(() => {
                  const c = document.querySelector('canvas')
                  return {
                    text: document.body.innerText,
                    canvas: c && [c.width, c.height],
                    center: c && [
                      ...c.getContext('2d').getImageData(400, 240, 1, 1).data
                    ],
                    viewport: window.edgeFixture?.position()
                  }
                })
              )
              throw error
            }
            const counters = await page.locator('canvas').evaluate((canvas) => {
              const context = canvas.getContext('2d')
              return [180, 400, 580].map((x) =>
                [100, 170, 240, 320].map((y) => {
                  const pixels = context.getImageData(x, y - 18, 1, 37).data
                  const fill = []
                  for (let i = 0; i < pixels.length; i += 4)
                    if (
                      pixels[i] < 195 &&
                      pixels[i + 1] > 165 &&
                      pixels[i + 2] > 210
                    )
                      fill.push(i / 4 - 18)
                  return {
                    count: fill.length,
                    from: fill[0],
                    to: fill.at(-1),
                    centerColor: [...context.getImageData(x, y, 1, 1).data]
                  }
                })
              )
            })
            for (const [empty, narrow, wide, full] of counters) {
              assert.deepEqual(empty.centerColor, [13, 38, 56, 255])
              assert.equal(empty.count, 0)
              assert.ok(
                narrow.count >= 8 && narrow.count <= 11,
                JSON.stringify(narrow)
              )
              assert.ok(
                wide.count >= 18 && wide.count <= 21,
                JSON.stringify(wide)
              )
              assert.ok(
                full.count >= 26 && full.count <= 29,
                JSON.stringify(full)
              )
              for (const row of [narrow, wide, full]) {
                assert.deepEqual(row.centerColor, waterpipeFill)
                assert.ok(
                  Math.abs(row.from + row.to + 1) <= 1,
                  JSON.stringify(row)
                )
              }
            }
            const graph = await page.locator('#graph').boundingBox()
            await page.mouse.click(graph.x + 400, graph.y + 253)
            assert.equal(await page.locator('#picked').textContent(), 'wide')
            await page.mouse.click(graph.x + 400, graph.y + 183)
            assert.equal(
              await page.locator('#picked').getAttribute('data-count'),
              '1'
            )
            if (variant === 'react-preset') {
              await page.screenshot({
                path: path.join(output, variant + '.png')
              })
              results.push({ variant, counters, errors })
              assert.deepEqual(errors, [])
              continue
            }
            const button = page.getByRole('button', {
              name: 'Open curve details'
            })
            const dialog = page.getByRole('dialog', {
              name: 'Relationship details'
            })
            const svg = page.locator('svg path[data-probe="alternate"]')
            const initialSvg = await svg.getAttribute('d')
            assert.match(initialSvg, / Q /)
            await page.mouse.click(graph.x + 400, graph.y + 431)
            assert.equal(await page.locator('#picked').textContent(), 'curve')
            await button.waitFor()
            assert.equal(
              await page
                .locator('[data-graphora-layer="edge-action"] button')
                .count(),
              1
            )
            const primaryPath = await button.getAttribute('data-path')
            assert.match(primaryPath, / Q /)
            assert.notEqual(primaryPath, initialSvg)
            const curvedFill = await page
              .locator('canvas')
              .evaluate((canvas, d) => {
                const path = document.createElementNS(
                  'http://www.w3.org/2000/svg',
                  'path'
                )
                path.setAttribute('d', d)
                const length = path.getTotalLength()
                return [0.15, 0.45, 0.8].map((fraction) => {
                  const point = path.getPointAtLength(length * fraction)
                  return [
                    ...canvas
                      .getContext('2d')
                      .getImageData(
                        Math.round(point.x),
                        Math.round(point.y),
                        1,
                        1
                      ).data
                  ]
                })
              }, primaryPath)
            for (const pixel of curvedFill)
              assert.deepEqual(pixel, waterpipeFill)

            const viewport = () =>
              page.evaluate(() => window.edgeFixture.position())
            const before = await viewport()
            await button.click()
            await dialog.waitFor()
            assert.equal(await page.locator('#detail').textContent(), 'curve')
            await page.getByRole('button', { name: 'Close details' }).click()
            await dialog.waitFor({ state: 'hidden' })
            await page.waitForFunction(
              () =>
                document.querySelector('[data-path]') === document.activeElement
            )
            await button.hover()
            await page.mouse.wheel(0, -90)
            await page.waitForTimeout(100)
            assert.deepEqual(await viewport(), before)
            await page.keyboard.press('Shift+Tab')
            await page.keyboard.press('Tab')
            assert.equal(
              await button.evaluate((node) => node === document.activeElement),
              true
            )
            await page.keyboard.press('Enter')
            await dialog.waitFor()
            assert.equal(await page.locator('#detail').textContent(), 'curve')
            assert.equal(
              await page.locator('#detail').getAttribute('data-count'),
              '2'
            )
            assert.equal(
              await page.locator('#picked').getAttribute('data-count'),
              '2'
            )
            await page.keyboard.press('Escape')
            await dialog.waitFor({ state: 'hidden' })
            await page.waitForFunction(
              () =>
                document.querySelector('[data-path]') === document.activeElement
            )
            if (framework === 'react')
              await page.waitForFunction(
                () =>
                  document.querySelector('[data-local-clicks]')?.dataset
                    .localClicks === '2'
              )
            await page.screenshot({ path: path.join(output, variant + '.png') })
            const png = await page.evaluate(async () => {
              const result = window.edgeFixture.png()
              const image = new Image()
              image.src = result.dataUrl
              await image.decode()
              const canvas = document.createElement('canvas')
              canvas.width = image.width
              canvas.height = image.height
              const ctx = canvas.getContext('2d')
              ctx.drawImage(image, 0, 0)
              const data = ctx.getImageData(
                0,
                0,
                canvas.width,
                canvas.height
              ).data
              let magentaPixels = 0
              for (let i = 0; i < data.length; i += 4)
                if (
                  data[i] === 219 &&
                  data[i + 1] === 39 &&
                  data[i + 2] === 119
                )
                  magentaPixels++
              return {
                url: result.dataUrl,
                layers: result.omittedLayerIds,
                magentaPixels,
                fullPixel: [...ctx.getImageData(400, 320, 1, 1).data],
                narrowCrop: window.edgeFixture.png('narrow').height,
                wideCrop: window.edgeFixture.png('wide').height
              }
            })
            assert.deepEqual(png.fullPixel, waterpipeFill)
            assert.ok(png.wideCrop >= 36 && png.narrowCrop < png.wideCrop)
            assert.equal(png.magentaPixels, 0)
            assert.deepEqual(png.layers.toSorted(), [
              'edge-action',
              'svg-stroke'
            ])
            await writeFile(
              path.join(output, variant + '-export.png'),
              Buffer.from(png.url.split(',')[1], 'base64')
            )
            const first = await button.boundingBox()
            await page.mouse.move(graph.x + 360, graph.y + 370)
            await page.mouse.down()
            await page.mouse.move(graph.x + 415, graph.y + 391, { steps: 6 })
            await page.mouse.up()
            await page.waitForFunction(
              (x) =>
                document.querySelector('[data-path]').getBoundingClientRect()
                  .left >
                x + 49,
              first.x
            )
            const panned = await button.boundingBox()
            assert.ok(Math.abs(panned.y - first.y - 21) < 2)
            assert.notEqual(await svg.getAttribute('d'), initialSvg)
            await page.mouse.move(graph.x + 415, graph.y + 391)
            await page.mouse.wheel(0, -90)
            await page.waitForFunction(
              (zoom) => window.edgeFixture.position().zoom > zoom,
              before.zoom
            )
            await button.focus()
            const priorShape = await button.getAttribute('data-path')
            await page.evaluate(() => window.edgeFixture.move())
            await page.waitForFunction(
              (d) => document.querySelector('[data-path]').dataset.path !== d,
              priorShape
            )
            assert.match(await button.getAttribute('data-path'), / L /)
            assert.equal(
              await button.evaluate((node) => node === document.activeElement),
              true
            )
            assert.equal((await button.boundingBox()).width, first.width)
            if (framework === 'react')
              assert.equal(await button.getAttribute('data-local-clicks'), '2')
            await button.focus()
            await page.evaluate(() => window.edgeFixture.remove())
            await button.waitFor({ state: 'detached' })
            assert.equal(
              await page
                .locator('#fallback')
                .evaluate((node) => node === document.activeElement),
              true
            )
            const alternate = await svg.evaluate((path) => {
              const point = path.getPointAtLength(path.getTotalLength() * 0.35)
              return { x: point.x, y: point.y }
            })
            await page.mouse.click(graph.x + alternate.x, graph.y + alternate.y)
            assert.equal(
              await page.locator('#picked').textContent(),
              'alternate'
            )
            await page
              .getByRole('button', { name: 'Open alternate details' })
              .click()
            await dialog.waitFor()
            assert.equal(
              await page.locator('#detail').textContent(),
              'alternate'
            )
            await page.keyboard.press('Escape')
            await dialog.waitFor({ state: 'hidden' })
            // The centerline is above the viewport. The wide stroke still reaches it.
            await page.evaluate(() =>
              window.edgeFixture.setViewport({
                center: { x: 0, y: 252 },
                zoom: 1
              })
            )
            await page.waitForFunction(() => {
              const context = document.querySelector('canvas').getContext('2d')
              return context.getImageData(400, 2, 1, 1).data[0] < 40
            })
            await page.evaluate(() => window.edgeFixture.destroy())
            assert.equal(await page.locator('[data-graphora-layer]').count(), 0)
            assert.deepEqual(errors, [])
            results.push({
              variant,
              counters,
              curvedFill,
              curvedPaths: [primaryPath, initialSvg],
              pngLayerOmissions: png.layers,
              pngCrops: { narrow: png.narrowCrop, wide: png.wideCrop },
              errors
            })
          } finally {
            await page.close()
          }
        }
        await writeFile(
          path.join(output, 'verification.json'),
          JSON.stringify(
            {
              revision: run('git', ['rev-parse', 'HEAD']).trim(),
              browser: browser.version(),
              installation,
              resolutions,
              artifacts: artifacts.filter((a) =>
                a.name.startsWith('@graphspotlight/')
              ),
              results
            },
            null,
            2
          ) + '\n'
        )
      } finally {
        await new Promise((resolve) => server.close(resolve))
      }
    }
  )
} catch (error) {
  console.error(error.stderr || error.stack)
  process.exitCode = 1
} finally {
  await browser.close()
}
