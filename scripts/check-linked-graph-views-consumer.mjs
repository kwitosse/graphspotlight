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
      path.join(root, 'apps/storybook/src/recipes/linked-graph-views.ts'),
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
      globalName: 'linkedViews',
      format: 'iife',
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
      const page = await browser.newPage()
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.setContent(`
        <div id="overview" style="position:relative;width:410px;height:210px"></div>
        <div id="review" style="position:relative;width:265px;height:170px"></div>
      `)
      await page.addScriptTag({ content: bundle.outputFiles[0].text })
      const result = await page.evaluate(async () => {
        const { document, linkedViews } = globalThis
        let state
        const fixture = linkedViews.mountLinkedGraphViews(
          {
            overview: document.getElementById('overview'),
            review: document.getElementById('review')
          },
          (next) => {
            state = next
          }
        )
        await new Promise((resolve) =>
          globalThis.requestAnimationFrame(() =>
            globalThis.requestAnimationFrame(resolve)
          )
        )
        const initial = state
        const paint = Array.from(
          document.querySelectorAll('canvas'),
          (canvas) => {
            const pixels = canvas
              .getContext('2d')
              .getImageData(0, 0, canvas.width, canvas.height).data
            return pixels.some(
              (value, index) =>
                index % 4 === 0 &&
                value === 181 &&
                pixels[index + 1] === 222 &&
                pixels[index + 2] === 211 &&
                pixels[index + 3] === 255
            )
          }
        )
        fixture.setCameraLink(true)
        fixture.pan('review', 1)
        const linked = state
        fixture.setSelectionLink(true)
        fixture.selectNode('overview', 'archive')
        const filtered = state
        // A hidden node is not a clear or a new intent from the filtered peer.
        fixture.selectNode('review', 'archive')
        fixture.setSelectionLink(false)
        fixture.setSelectionLink(true)
        const relinked = state
        fixture.setReviewFilter(false)
        const revealed = state
        fixture.setSelectionLink(false)
        fixture.selectNode('overview', 'publish')
        fixture.selectNode('review', null)
        fixture.setSelectionLink(true)
        const cleared = state
        fixture.reset()
        const reset = state
        fixture.destroy()
        return {
          initial,
          paint,
          linked,
          filtered,
          relinked,
          revealed,
          cleared,
          reset,
          canvases: document.querySelectorAll('canvas').length
        }
      })
      assert.deepEqual(result.paint, [true, true])
      assert.deepEqual(result.initial.views.overview.size, {
        width: 410,
        height: 210
      })
      assert.deepEqual(result.initial.views.review.size, {
        width: 265,
        height: 170
      })
      assert.deepEqual(
        result.linked.views.overview.camera,
        result.linked.views.review.camera
      )
      assert.equal(result.linked.views.overview.cameraIntents, 0)
      assert.equal(result.linked.views.overview.cameraCopies, 1)
      assert.deepEqual(result.filtered.views.overview.selectedNodeIds, [
        'archive'
      ])
      assert.deepEqual(result.filtered.views.review.selectedNodeIds, [])
      assert.deepEqual(result.filtered.hiddenSelection.review, {
        selectedNodeIds: ['archive'],
        selectedEdgeIds: []
      })
      assert.deepEqual(
        result.relinked.hiddenSelection,
        result.filtered.hiddenSelection
      )
      assert.equal(result.relinked.views.review.selectionIntents, 0)
      assert.deepEqual(result.cleared.views.overview.selectedNodeIds, [])
      assert.deepEqual(result.cleared.views.review.selectedNodeIds, [])
      assert.equal(result.cleared.views.review.selectionIntents, 1)
      assert.deepEqual(result.revealed.views.review.selectedNodeIds, [
        'archive'
      ])
      assert.equal(result.revealed.views.review.selectionIntents, 0)
      assert.equal(result.reset.linkCameras, false)
      assert.equal(result.reset.linkSelection, false)
      assert.deepEqual(
        result.reset.views.overview.camera,
        result.initial.views.overview.camera
      )
      assert.deepEqual(
        result.reset.views.review.camera,
        result.initial.views.review.camera
      )
      assert.equal(result.canvases, 0)
      assert.deepEqual(errors, [])
      return result
    } finally {
      await browser.close()
    }
  },
  {
    sdkTarballDirectory: process.env.GRAPHORA_SDK_TARBALLS,
    consumerDependencies: [
      '@graphspotlight/core',
      '@graphspotlight/engine',
      '@graphspotlight/renderer',
      '@graphspotlight/interactions',
      'typescript'
    ]
  }
)
process.stdout.write(JSON.stringify(evidence, null, 2) + '\n')
