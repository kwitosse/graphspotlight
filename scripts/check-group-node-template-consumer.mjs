import assert from 'node:assert/strict'
import { copyFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { chromium, expect } from '@playwright/test'
import { build } from 'esbuild'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const packages = ['core', 'engine', 'renderer', 'interactions'].map(
  (name) => '@graphspotlight/' + name
)
const report = await withPackedConsumer(
  root,
  async ({ consumer, run, artifacts }) => {
    await copyFile(
      path.join(root, 'apps/storybook/src/recipes/group-node-template.ts'),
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
      globalName: 'groupExample',
      metafile: true,
      write: false
    })
    const inputs = Object.keys(bundle.metafile.inputs)
    assert.ok(
      inputs.every((id) => id === 'recipe.ts' || id.startsWith('node_modules/'))
    )
    for (const name of packages)
      assert.ok(
        inputs.some((id) => id.includes('/' + name + '/dist/')),
        name
      )
    const browser = await chromium.launch()
    try {
      const page = await browser.newPage()
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.setContent(
        '<div id="graph" style="position:relative;width:480px;height:248px"></div>'
      )
      await page.addScriptTag({ content: bundle.outputFiles[0].text })
      function readout() {
        return page.evaluate(() => globalThis.groupExampleState)
      }
      await page.evaluate(() => {
        const { document, groupExample } = globalThis
        globalThis.fixture = groupExample.mountGroupNodeTemplate(
          document.getElementById('graph'),
          (state) => {
            globalThis.groupExampleState = state
          }
        )
      })
      const initial = await readout()
      assert.deepEqual(initial.cards, ['intake', 'dispatch'])
      assert.equal(initial.backgrounds, 1)
      const toggle = page.getByRole('button', {
        name: 'Use native node bodies'
      })
      await toggle.click()
      await expect(toggle).toHaveAttribute('aria-pressed', 'true')
      const native = await readout()
      assert.deepEqual(native.cards, [])
      assert.equal(native.picks, 0)
      await toggle.press('Space')
      const result = await page.evaluate(() => {
        const { fixture, document, DOMParser } = globalThis
        const { svg, png } = fixture.capture()
        const vector = new DOMParser().parseFromString(svg.svg, 'image/svg+xml')
        fixture.setView('outside')
        const outside = globalThis.groupExampleState
        fixture.destroy()
        return {
          containsGroup: svg.svg.includes('rx="18"'),
          templateBodies: vector.querySelectorAll(
            'polygon[fill="#246269"], polygon[fill="#405d91"]'
          ).length,
          nativeBodiesInTemplate: vector.querySelectorAll(
            'path[fill="#cfdebc"]'
          ).length,
          includesGroup: svg.includedLayerIds.includes('relay-background'),
          htmlOmitted:
            svg.omittedLayerIds.includes('native-body-control') &&
            png.omittedLayerIds?.includes('native-body-control') === true,
          pngSize: [png.width, png.height],
          outside,
          remaining: document.querySelector('#graph').childElementCount
        }
      })
      assert.equal(result.containsGroup, true)
      assert.equal(result.templateBodies, 2)
      assert.equal(result.nativeBodiesInTemplate, 0)
      assert.equal(result.includesGroup, true)
      assert.equal(result.htmlOmitted, true)
      assert.deepEqual(result.pngSize, [960, 496])
      assert.deepEqual(result.outside.cards, [])
      assert.equal(result.outside.backgrounds, 0)
      assert.equal(result.outside.picks, 0)
      assert.equal(result.remaining, 0)
      assert.deepEqual(errors, [])
      return {
        chromium: browser.version(),
        bundledInputs: inputs.length,
        artifacts: artifacts.filter(({ name }) => packages.includes(name)),
        initial,
        native,
        ...result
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
process.stdout.write(JSON.stringify(report, null, 2) + '\n')
