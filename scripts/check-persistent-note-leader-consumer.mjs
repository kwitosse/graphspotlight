import assert from 'node:assert/strict'
import { copyFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { chromium } from '@playwright/test'
import { build } from 'esbuild'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const packages = ['core', 'engine', 'interactions', 'renderer'].map(
  (name) => '@graphspotlight/' + name
)
const result = await withPackedConsumer(
  root,
  async ({ consumer, run, artifacts }) => {
    await copyFile(
      path.join(root, 'apps/storybook/src/recipes/persistent-note-leader.ts'),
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
      globalName: 'sampleNote',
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
      const fixture = 'http://127.0.0.1:43117/note/'
      await page.route(fixture, (route) =>
        route.fulfill({
          contentType: 'text/html',
          body: '<main id="graph" style="position:relative;width:480px;height:310px"></main>'
        })
      )
      async function mount() {
        await page.addScriptTag({ content: bundle.outputFiles[0].text })
        await page.evaluate(() => {
          const { document, sampleNote } = globalThis
          globalThis.mounted = sampleNote.mountPersistentNote(
            document.getElementById('graph'),
            (state) => {
              globalThis.readout = state
            }
          )
        })
      }
      await page.goto(fixture)
      await mount()
      const first = await page.evaluate(() => globalThis.readout)
      assert.equal(first.note.anchor.id, 'relay-west')
      const canvas = await page.locator('canvas').boundingBox()
      assert.ok(canvas && first.line)
      await page.mouse.click(
        canvas.x + first.line.owner.x + 144,
        canvas.y + first.line.owner.y
      )
      const saved = await page.evaluate(() => {
        globalThis.mounted.save()
        const { svg, png } = globalThis.mounted.exportViewport()
        return {
          anchor: globalThis.readout.note.anchor,
          leader: svg.includedLayerIds.includes('relay-note-leader'),
          hasLeader: svg.svg.includes('<line') && svg.svg.includes('#6941a5'),
          text: svg.svg.includes('Review &lt;route&gt;'),
          size: [png.width, png.height]
        }
      })
      assert.deepEqual(saved, {
        anchor: { type: 'node', id: 'relay-east' },
        leader: true,
        hasLeader: true,
        text: true,
        size: [960, 620]
      })
      await page.evaluate(() => globalThis.mounted.destroy())
      assert.equal(
        await page.locator('#graph').evaluate((host) => host.childElementCount),
        0
      )
      await page.reload()
      await mount()
      const restored = await page.evaluate(() => globalThis.readout)
      assert.equal(restored.note.anchor.id, 'relay-east')
      assert.equal(restored.storage, 'Restored the saved note document.')
      assert.ok(restored.line)
      assert.equal(restored.leaderStatus, 'drawn')
      await page.evaluate(() => globalThis.mounted.destroy())

      const storageKey = 'graphspotlight:synthetic-relay-note:v1'
      const legacyDocument = {
        version: 1,
        annotations: [
          {
            id: 'relay-review',
            text: 'Review <route>',
            anchor: { type: 'node', id: 'relay-east' }
          }
        ]
      }
      await page.evaluate(
        ({ key, document }) =>
          globalThis.localStorage.setItem(key, JSON.stringify(document)),
        { key: storageKey, document: legacyDocument }
      )
      await page.reload()
      await mount()
      const covered = await page.evaluate((key) => {
        const { mounted, readout, localStorage, DOMParser } = globalThis
        const { svg } = mounted.exportViewport()
        const document = new DOMParser().parseFromString(
          svg.svg,
          'image/svg+xml'
        )
        mounted.save()
        return {
          status: readout.status,
          leaderStatus: readout.leaderStatus,
          hasLine:
            readout.line !== undefined ||
            document.querySelector('line[stroke="#6941a5"]') !== null,
          hasText: svg.svg.includes('Review &lt;route&gt;'),
          saved: JSON.parse(localStorage.getItem(key))
        }
      }, storageKey)
      assert.deepEqual(covered, {
        status: 'visible',
        leaderStatus: 'anchor-covered',
        hasLine: false,
        hasText: true,
        saved: legacyDocument
      })
      await page.evaluate(() => globalThis.mounted.destroy())
      assert.deepEqual(errors, [])
      return {
        chromium: browser.version(),
        inputs: inputs.length,
        artifacts: artifacts.filter(({ name }) => packages.includes(name)),
        saved,
        restored,
        covered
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
process.stdout.write(JSON.stringify(result, null, 2) + '\n')
