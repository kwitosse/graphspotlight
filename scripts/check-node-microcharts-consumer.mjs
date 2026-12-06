import assert from 'node:assert/strict'
import { copyFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { chromium } from '@playwright/test'
import { build } from 'esbuild'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const report = await withPackedConsumer(
  root,
  async ({ consumer, run }) => {
    await copyFile(
      path.join(root, 'apps/storybook/src/recipes/node-microcharts.ts'),
      path.join(consumer, 'recipe.ts')
    )
    run(
      process.execPath,
      [
        'node_modules/typescript/bin/tsc',
        '--strict',
        '--noEmit',
        '--target',
        'ES2022',
        '--module',
        'NodeNext',
        'recipe.ts'
      ],
      consumer
    )
    const bundle = await build({
      absWorkingDir: consumer,
      entryPoints: ['recipe.ts'],
      bundle: true,
      format: 'iife',
      globalName: 'microcharts',
      metafile: true,
      write: false
    })
    const inputs = Object.keys(bundle.metafile.inputs)
    assert.ok(
      inputs.every(
        (input) => input === 'recipe.ts' || input.startsWith('node_modules/')
      )
    )
    for (const name of ['engine', 'renderer', 'interactions'])
      assert.ok(
        inputs.some((input) =>
          input.includes('/@graphspotlight/' + name + '/dist/')
        )
      )
    const browser = await chromium.launch()
    try {
      const page = await browser.newPage({
        viewport: { width: 320, height: 720 }
      })
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.setContent(
        '<main id="graph" style="position:relative;width:290px;height:360px"></main>'
      )
      await page.addScriptTag({ content: bundle.outputFiles[0].text })
      await page.evaluate(() => {
        const { microcharts } = globalThis
        globalThis.selected = null
        globalThis.chart = microcharts.mountNodeMicrocharts(
          globalThis.document.querySelector('#graph'),
          (id) => {
            globalThis.selected = id
          }
        )
        globalThis.chart.select('worker')
      })
      const distributions = await page.evaluate(() => {
        const { prepareDistribution } = globalThis.microcharts
        const sparse = [5]
        sparse[2] = 3
        const sparseOther = [12, 9, 6, 3]
        sparseOther[5] = 1
        return [
          sparse,
          sparseOther,
          [5, undefined, 3],
          [5, null, 3],
          [0, 0, 0]
        ].map(prepareDistribution)
      })
      assert.deepEqual(distributions, [
        { state: 'missing', total: null, values: [5, null, 3], shares: [] },
        {
          state: 'missing',
          total: null,
          values: [12, 9, 6, 3, null, 1],
          shares: []
        },
        { state: 'missing', total: null, values: [5, null, 3], shares: [] },
        { state: 'missing', total: null, values: [5, null, 3], shares: [] },
        { state: 'zero', total: 0, values: [0, 0, 0], shares: [] }
      ])
      const framebuffer = page.locator('#graph canvas')
      const reports = []
      for (const mode of ['ring', 'bars']) {
        await page.evaluate((mode) => {
          globalThis.chart.setMode(mode)
          globalThis.chart.select('worker')
        }, mode)
        const target = await framebuffer.evaluate(async (canvas) => {
          await new Promise((resolve) =>
            globalThis.requestAnimationFrame(() =>
              globalThis.requestAnimationFrame(resolve)
            )
          )
          const data = canvas
            .getContext('2d')
            .getImageData(
              0,
              0,
              canvas.width,
              Math.floor(canvas.height / 3)
            ).data
          for (let i = 0; i < data.length; i += 4)
            if (
              data[i] === 7 &&
              data[i + 1] === 89 &&
              data[i + 2] === 133 &&
              data[i + 3] === 255
            )
              return {
                x: ((i / 4) % canvas.width) + 0.5,
                y: Math.floor(i / 4 / canvas.width) + 0.5
              }
          return null
        })
        assert.ok(target, 'Expected a painted gateway mark in ' + mode)
        await framebuffer.click({ position: target })
        const result = await page.evaluate(async (mode) => {
          const {
            chart,
            selected,
            createImageBitmap,
            fetch,
            OffscreenCanvas,
            DOMParser
          } = globalThis
          const png = chart.png()
          const svg = chart.svg()
          const image = await createImageBitmap(
            await (await fetch(png.dataUrl)).blob()
          )
          const decoded = new OffscreenCanvas(
            image.width,
            image.height
          ).getContext('2d')
          decoded.drawImage(image, 0, 0)
          const data = decoded.getImageData(
            0,
            0,
            image.width,
            image.height
          ).data
          const blue = data.some(
            (channel, i) =>
              i % 4 === 0 &&
              channel === 7 &&
              data[i + 1] === 89 &&
              data[i + 2] === 133 &&
              data[i + 3] === 255
          )
          const xml = new DOMParser().parseFromString(svg.svg, 'image/svg+xml')
          const selector =
            mode === 'ring' ? 'path[stroke="#075985"]' : 'rect[fill="#075985"]'
          return {
            selected,
            blue,
            vectors: xml.querySelectorAll(selector).length,
            invalid: xml.querySelectorAll('parsererror,image').length
          }
        }, mode)
        assert.deepEqual(result, {
          selected: 'gateway',
          blue: true,
          vectors: 2,
          invalid: 0
        })
        reports.push({ mode, ...result })
      }
      const timing = await page.evaluate(() => {
        const values = globalThis.microcharts.measureMicrocharts(
          globalThis.document
        )
        globalThis.chart.destroy()
        return {
          values,
          remainingCanvases:
            globalThis.document.querySelectorAll('canvas').length
        }
      })
      assert.equal(timing.remainingCanvases, 0)
      assert.deepEqual(
        timing.values.map(({ marks }) => marks),
        [13, 18]
      )
      assert.deepEqual(errors, [])
      return { chromium: browser.version(), distributions, reports, ...timing }
    } finally {
      await browser.close()
    }
  },
  {
    consumerDependencies: [
      '@graphspotlight/engine',
      '@graphspotlight/renderer',
      '@graphspotlight/interactions',
      'typescript'
    ]
  }
)
process.stdout.write(JSON.stringify(report, null, 2) + '\n')
