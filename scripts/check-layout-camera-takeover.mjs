import assert from 'node:assert/strict'
import { copyFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { build } from 'esbuild'
import { chromium } from '@playwright/test'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const evidence = await withPackedConsumer(
  root,
  async ({ consumer, run }) => {
    await copyFile(
      path.join(root, 'apps/storybook/src/recipes/layout-presentation.ts'),
      path.join(consumer, 'recipe.ts')
    )
    run(
      process.execPath,
      [
        'node_modules/typescript/bin/tsc',
        '--noEmit',
        '--strict',
        '--module',
        'NodeNext',
        '--target',
        'ES2022',
        'recipe.ts'
      ],
      consumer
    )
    const bundle = await build({
      absWorkingDir: consumer,
      entryPoints: ['recipe.ts'],
      bundle: true,
      globalName: 'sdk',
      format: 'iife',
      write: false
    })
    const browser = await chromium.launch()
    try {
      const checks = []
      for (const dpr of [1, 2]) {
        const page = await browser.newPage({ deviceScaleFactor: dpr })
        await page.setContent('<main style="width:640px;height:400px"></main>')
        await page.addScriptTag({ content: bundle.outputFiles[0].text })
        checks.push(await check(page, dpr))
        await page.close()
      }
      return { chromium: browser.version(), checks }
    } finally {
      await browser.close()
    }
  },
  {
    consumerDependencies: [
      '@graphspotlight/core',
      '@graphspotlight/engine',
      '@graphspotlight/interactions',
      '@graphspotlight/layouts',
      '@graphspotlight/renderer',
      '@dagrejs/dagre',
      'd3-force',
      'typescript'
    ]
  }
)
process.stdout.write(JSON.stringify(evidence, null, 2) + '\n')

async function check(page, dpr) {
  await page.evaluate(() => {
    globalThis.scene = globalThis.sdk.mountLayoutPresentation(
      globalThis.document.querySelector('main'),
      (result) => {
        globalThis.report = result
      }
    )
    globalThis.wheelEvents = 0
    globalThis.document
      .querySelector('main')
      .addEventListener('wheel', (event) => {
        if (event.defaultPrevented) globalThis.wheelEvents++
      })
    globalThis.positionEvents = 0
    globalThis.scene.engine.on('node:positions-updated', () => {
      globalThis.positionEvents++
    })
  })
  const action = (name) =>
    page.evaluate((name) => globalThis.scene.runMotion(name), name)
  const status = () => page.evaluate(() => globalThis.report)
  const wheel = async () => {
    const surface = await page.locator('main').boundingBox()
    assert.ok(surface)
    await page.mouse.move(
      surface.x + surface.width / 2,
      surface.y + surface.height / 2
    )
    const observed = await page.evaluate(() => globalThis.wheelEvents)
    await page.mouse.wheel(0, 100)
    await page.waitForFunction(
      (count) => globalThis.wheelEvents === count + 1,
      observed
    )
  }
  const advance = () => action('advance')
  assert.deepEqual(
    await page
      .locator('canvas')
      .evaluate((canvas) => [canvas.width, canvas.height]),
    [640 * dpr, 400 * dpr]
  )
  await action('layout animation')
  await advance()
  await action('fit now')
  assert.equal((await status()).action, 'cancelled')

  await action('layout with manual zoom and fit')
  await advance()
  const beforeWheel = (await status()).viewport.zoom
  await wheel()
  await page.waitForFunction(
    (zoom) => globalThis.scene.engine.getViewport().zoom < zoom,
    beforeWheel
  )
  await advance()
  assert.equal((await status()).clock.callbacks, 1)
  await action('fit now')
  const fitCamera = (await status()).viewport
  await advance()
  const pending = await status()
  assert.deepEqual(pending.viewport, fitCamera)
  assert.equal(pending.publications, 0)
  await advance()
  const completed = await status()
  assert.equal(completed.action, 'completed')
  assert.equal(completed.publications, 1)
  assert.equal(completed.sourcePosition.y, 39)
  assert.deepEqual(completed.viewport, fitCamera)
  assert.equal(await page.evaluate(() => globalThis.positionEvents), 1)

  await page.evaluate(() =>
    globalThis.scene.engine.setViewport({ minZoom: 1, maxZoom: 1 })
  )
  await action('layout with manual zoom and fit')
  await advance()
  await wheel()
  await advance()
  assert.equal((await status()).viewport.zoom, 1)
  assert.equal((await status()).clock.callbacks, 1)
  await action('fit now')
  await page.evaluate(() =>
    globalThis.scene.engine.updateNodeMeasurements([
      { id: 'gateway', width: 50, height: 20 }
    ])
  )
  assert.equal((await status()).action, 'cancelled')
  assert.equal(await page.evaluate(() => globalThis.positionEvents), 1)

  return {
    dpr,
    defaultFit: 'cancelled',
    wheelAndFit: completed.action,
    finalViewport: fitCamera,
    measurement: 'cancelled'
  }
}
