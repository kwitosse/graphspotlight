import assert from 'node:assert/strict'
import { copyFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { build } from 'esbuild'
import { chromium, webkit } from '@playwright/test'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const evidence = await withPackedConsumer(
  root,
  async ({ consumer, run }) => {
    await copyFile(
      path.join(root, 'apps/storybook/src/recipes/layout-presentation.ts'),
      path.join(consumer, 'recipe.ts')
    )
    await writeFile(
      path.join(consumer, 'entry.ts'),
      [
        "export * from './recipe.js'",
        "export { createGraphEngine } from '@graphspotlight/engine'",
        "export { CanvasGraphRenderer } from '@graphspotlight/renderer'"
      ].join('\n')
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
        'entry.ts'
      ],
      consumer
    )
    const bundle = await build({
      absWorkingDir: consumer,
      entryPoints: ['entry.ts'],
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
      const reentrant = [
        await checkNativeCompletion(browser, 'chromium', bundle)
      ]
      const safari = await webkit.launch()
      try {
        reentrant.push(await checkNativeCompletion(safari, 'webkit', bundle))
      } finally {
        await safari.close()
      }
      return { chromium: browser.version(), checks, reentrant }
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

  await action('layout animation')
  await advance()
  await wheel()
  await page.waitForFunction(() => globalThis.report.action === 'cancelled')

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
    defaultWheel: 'cancelled',
    wheelAndFit: completed.action,
    finalViewport: fitCamera,
    measurement: 'cancelled'
  }
}

async function checkNativeCompletion(browser, name, bundle) {
  const page = await browser.newPage()
  await page.setContent('<main style="width:640px;height:400px"></main>')
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  const cases = []
  try {
    for (const change of [
      'unmount',
      'cancel',
      'radius',
      'font',
      'measurement',
      'host position',
      'same measurement',
      'paint',
      'fit'
    ]) {
      const result = await page.evaluate(async (change) => {
        const { createGraphEngine, CanvasGraphRenderer } = globalThis.sdk
        let sawIntermediate
        const intermediate = new Promise((resolve) => {
          sawIntermediate = resolve
        })
        let lastCamera
        let reachedFinalPreview = false
        class RecordingRenderer extends CanvasGraphRenderer {
          render(snapshot) {
            const { x } = snapshot.nodes[0].position
            if (x > 0 && x < 100) {
              lastCamera = snapshot.viewport
              sawIntermediate()
            }
            if (x === 100 && engine.store.getNode('a').position.x === 0)
              reachedFinalPreview = true
            super.render(snapshot)
          }
        }
        const engine = createGraphEngine({
          graph: {
            nodes: [
              { id: 'a', position: { x: 0, y: 0 }, label: 'Alpha' },
              { id: 'b', position: { x: 200, y: 0 } }
            ],
            edges: []
          },
          renderer: new RecordingRenderer(),
          resizeObserverFactory: null
        })
        const measurements = [{ id: 'a', width: 50, height: 20 }]
        engine.mount(globalThis.document.querySelector('main'))
        engine.updateNodeMeasurements(measurements)
        engine.render()
        const positions = []
        engine.on('node:positions-updated', () =>
          positions.push(engine.store.getNode('a').position)
        )
        const animation = engine.animateLayoutResult(
          {
            positions: [{ id: 'a', key: 'a', position: { x: 100, y: 100 } }],
            bounds: {
              minX: 100,
              minY: 0,
              maxX: 200,
              maxY: 100,
              width: 100,
              height: 100
            }
          },
          {
            cameraUpdates: 'continue-layout',
            fitToView: true,
            durationMs: 180,
            reducedMotion: false
          }
        )
        await Promise.race([
          intermediate,
          animation.finished.then(() => {
            if (lastCamera === undefined)
              throw new Error('No intermediate native frame')
          })
        ])
        let calls = 0
        let sourceAfterCallback
        let callbackCamera
        const off = engine.onLifecycle('render:scheduled', ({ reason }) => {
          if (reason !== 'manual') return
          off()
          calls++
          if (change === 'unmount') engine.unmount()
          else if (change === 'cancel') animation.cancel()
          else if (change === 'host position')
            engine.store.updateNodePositions([
              { id: 'a', position: { x: 7, y: 8 } }
            ])
          else if (change === 'measurement')
            engine.updateNodeMeasurements([{ id: 'a', width: 60, height: 20 }])
          else if (change === 'same measurement')
            engine.updateNodeMeasurements(measurements)
          else if (change === 'fit') engine.fitToView()
          else
            engine.setStyleRules({
              nodes: [
                {
                  id: 'reentrant',
                  appearance:
                    change === 'radius'
                      ? { node: { radius: 29 } }
                      : change === 'font'
                        ? { label: { fontSize: 25 } }
                        : { node: { fill: '#123456' } }
                }
              ]
            })
          sourceAfterCallback = engine.store.getNode('a').position
          callbackCamera = engine.getViewport()
        })
        const settled = []
        await animation.finished.then(({ status }) => settled.push(status))
        await new Promise((resolve) =>
          globalThis.requestAnimationFrame(() =>
            globalThis.requestAnimationFrame(resolve)
          )
        )
        const result = {
          calls,
          settled,
          sourceAfterCallback,
          source: engine.store.getNode('a').position,
          positions,
          reachedFinalPreview,
          camera: engine.getViewport(),
          lastCamera,
          callbackCamera
        }
        off()
        engine.destroy()
        return result
      }, change)
      const completed = ['same measurement', 'paint', 'fit'].includes(change)
      const source =
        change === 'host position' ? { x: 7, y: 8 } : { x: 0, y: 0 }
      const target = { x: 100, y: 100 }
      const context = `${name}/${change}`
      assert.equal(result.calls, 1, context)
      assert.deepEqual(
        result.settled,
        [completed ? 'completed' : 'cancelled'],
        context
      )
      assert.deepEqual(result.sourceAfterCallback, source, context)
      assert.deepEqual(result.source, completed ? target : source, context)
      assert.deepEqual(
        result.positions,
        completed ? [target] : change === 'host position' ? [source] : [],
        context
      )
      assert.equal(result.reachedFinalPreview, false, context)
      if (!completed)
        assert.deepEqual(result.camera, result.lastCamera, context)
      if (change === 'fit')
        assert.deepEqual(result.camera, result.callbackCamera, context)
      cases.push({ change, ...result })
    }
    return { browser: name, version: browser.version(), cases }
  } finally {
    await page.close()
  }
}
