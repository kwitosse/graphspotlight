import assert from 'node:assert/strict'
import { copyFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { chromium } from '@playwright/test'
import { build } from 'esbuild'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const result = await withPackedConsumer(
  root,
  async ({ consumer, run }) => {
    await copyFile(
      path.join(root, 'apps/storybook/src/recipes/node-signal.ts'),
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
      globalName: 'nodeSignal',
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
      const page = await browser.newPage({ reducedMotion: 'reduce' })
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.setContent(
        '<div id="graph" style="position:relative;width:320px;height:250px"></div>'
      )
      await page.addScriptTag({ content: bundle.outputFiles[0].text })
      const report = await page.evaluate(() => {
        const { document, nodeSignal } = globalThis
        const host = document.querySelector('#graph')
        let state
        const graph = nodeSignal.mountNodeSignal(host, (value) => {
          state = value
        })
        const target = { x: 136, y: 111 }
        const margin = { x: 103, y: 111 }
        const before = graph.inspectExports()
        const beforePick = [
          graph.pick(target)?.nodeId,
          graph.pick(margin)?.type ?? null
        ]
        graph.receive()
        const during = graph.inspectExports()
        const activeState = state
        const duringPick = [
          graph.pick(target)?.nodeId,
          graph.pick(margin)?.type ?? null
        ]
        const ring = host.querySelector('[data-node-signal]')
        const display = !!ring?.getClientRects().length
        const animations = ring?.getAnimations({ subtree: true }).length
        graph.cancel()
        const after = graph.inspectExports()
        const cancelled = state.phase
        graph.receive()
        const afterRetry = state.phase
        graph.destroy()
        return {
          beforePick,
          duringPick,
          activeState,
          display,
          animations,
          cancelled,
          afterRetry,
          pngIdentical: before.png.dataUrl === during.png.dataUrl,
          svgIdentical: before.svg.svg === during.svg.svg,
          pngOmitted: during.png.omittedLayerIds,
          svgOmitted: during.svg.omittedLayerIds,
          afterOmitted: after.svg.omittedLayerIds,
          canvases: host.querySelectorAll('canvas').length,
          overlays: host.querySelectorAll('[data-node-signal]').length
        }
      })
      assert.equal(report.activeState.phase, 'active')
      assert.equal(report.activeState.motion, 'static')
      assert.equal(report.display, true)
      assert.equal(report.animations, 0)
      assert.deepEqual(report.beforePick, ['gateway', 'canvas'])
      assert.deepEqual(report.duringPick, report.beforePick)
      assert.equal(report.pngIdentical, true)
      assert.equal(report.svgIdentical, true)
      assert.deepEqual(report.pngOmitted, ['gateway-message'])
      assert.deepEqual(report.svgOmitted, ['gateway-message'])
      assert.deepEqual(report.afterOmitted, [])
      assert.equal(report.cancelled, 'cancelled')
      assert.equal(report.afterRetry, 'cancelled')
      assert.equal(report.canvases, 0)
      assert.equal(report.overlays, 0)
      assert.deepEqual(errors, [])
      return { chromium: browser.version(), ...report }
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
process.stdout.write(JSON.stringify(result, null, 2) + '\n')
