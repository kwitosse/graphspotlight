import assert from 'node:assert/strict'
import { copyFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { chromium } from '@playwright/test'
import { build } from 'esbuild'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const recipe = 'orthogonal-trunk.ts'
const packages = ['core', 'engine', 'interactions', 'layouts', 'renderer'].map(
  (name) => '@graphspotlight/' + name
)
const proof = await withPackedConsumer(
  root,
  async ({ consumer, run, artifacts }) => {
    await copyFile(
      path.join(root, 'apps/storybook/src/recipes', recipe),
      path.join(consumer, recipe)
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
        recipe
      ],
      consumer
    )
    const app = await build({
      absWorkingDir: consumer,
      entryPoints: [recipe],
      bundle: true,
      format: 'iife',
      globalName: 'trunkRecipe',
      write: false,
      metafile: true
    })
    const inputs = Object.keys(app.metafile.inputs)
    assert.ok(
      inputs.every(
        (name) => name === recipe || name.startsWith('node_modules/')
      )
    )
    for (const name of packages)
      assert.ok(
        inputs.some((file) => file.includes('/' + name + '/dist/')),
        name
      )
    const browser = await chromium.launch()
    try {
      const page = await browser.newPage()
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.setContent(
        '<main id="surface" style="position:relative;width:640px;height:320px"></main>'
      )
      await page.addScriptTag({ content: app.outputFiles[0].text })
      const runMode = (mode) =>
        page.evaluate(async (value) => {
          const { document, trunkRecipe } = globalThis
          globalThis.handle?.destroy()
          globalThis.handle = trunkRecipe.mountOrthogonalTrunk(
            document.getElementById('surface'),
            value,
            (next) => {
              globalThis.readout = next
            }
          )
          await globalThis.handle.ready
          return globalThis.readout
        }, mode)
      const individual = await runMode('individual')
      const shared = await runMode('shared')
      assert.equal(individual.report.outcome, 'individual')
      assert.equal(shared.report.outcome, 'shared')
      assert.equal(shared.report.sharedLength, 194)
      assert.equal(
        shared.report.baselineCrossings,
        individual.report.shownCrossings
      )
      const canvas = await page.locator('canvas').boundingBox()
      assert.ok(canvas)
      const branch = shared.probes.branch
      await page.mouse.click(canvas.x + branch.x, canvas.y + branch.y)
      assert.equal(
        await page.evaluate(() => globalThis.readout.selected),
        'payload'
      )
      const trunk = shared.probes.trunk
      await page.mouse.click(canvas.x + trunk.x, canvas.y + trunk.y)
      const picked = await page.evaluate(() => globalThis.readout)
      assert.equal(picked.selected, 'payload')
      assert.equal(
        picked.message,
        'Overlapping paths: payload, copy. Choose an original edge.'
      )
      const output = await page.evaluate(() => {
        const { DOMParser, trunkRecipe, handle } = globalThis
        const { svg, png } = handle.capture()
        const doc = new DOMParser().parseFromString(svg.svg, 'image/svg+xml')
        const colors = trunkRecipe.fixtureEdges.map(({ id, stroke }) =>
          id === 'payload' ? trunkRecipe.selectedTrunkStroke : stroke
        )
        return {
          parserError: !!doc.querySelector('parsererror'),
          pngSize: [png.width, png.height],
          edgePaths: colors.map(
            (stroke) =>
              doc.querySelectorAll('path[stroke="' + stroke + '"]').length
          ),
          arrows: colors.map(
            (stroke) =>
              doc.querySelectorAll('polygon[fill="' + stroke + '"]').length
          )
        }
      })
      assert.deepEqual(output, {
        parserError: false,
        pngSize: [1280, 640],
        edgePaths: [1, 1, 1, 1],
        arrows: [1, 1, 1, 1]
      })
      const blocked = await runMode('blocked')
      assert.equal(blocked.report.outcome, 'blocked')
      assert.equal(blocked.report.blocker, 'gate')
      assert.equal(blocked.report.sharedLength, 0)
      assert.equal(
        blocked.report.shownCrossings,
        blocked.report.baselineCrossings
      )
      for (const { report } of [individual, shared, blocked])
        assert.deepEqual([...report.originalEdges].sort(), [
          'copy',
          'payload',
          'receipt',
          'retry'
        ])
      await page.evaluate(() => globalThis.handle.destroy())
      assert.equal(
        await page.locator('#surface').evaluate((el) => el.childElementCount),
        0
      )
      assert.deepEqual(errors, [])
      return {
        chromium: browser.version(),
        inputCount: inputs.length,
        artifacts: artifacts.filter(({ name }) => packages.includes(name)),
        individual: individual.report,
        shared: shared.report,
        blocked: blocked.report,
        picked: picked.message,
        output
      }
    } finally {
      await browser.close()
    }
  },
  {
    consumerDependencies: [...packages, 'typescript'],
    sdkTarballDirectory: process.env.GRAPHORA_SDK_TARBALLS
  }
)
process.stdout.write(JSON.stringify(proof, null, 2) + '\n')
