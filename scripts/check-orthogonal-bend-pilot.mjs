/* global DOMParser */
import assert from 'node:assert/strict'
import { copyFile } from 'node:fs/promises'
import { log } from 'node:console'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { chromium, expect } from '@playwright/test'
import { build } from 'esbuild'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const names = ['core', 'editing', 'engine', 'renderer'].map(
  (name) => '@graphspotlight/' + name
)

await withPackedConsumer(
  root,
  async ({ consumer, run }) => {
    await copyFile(
      path.join(root, 'examples/vanilla/orthogonal-bend/pilot.ts'),
      path.join(consumer, 'pilot.ts')
    )
    run(
      'pnpm',
      [
        'exec',
        'tsc',
        '--strict',
        '--noEmit',
        '--exactOptionalPropertyTypes',
        '--skipLibCheck',
        '--target',
        'ES2022',
        '--module',
        'ESNext',
        '--moduleResolution',
        'Bundler',
        'pilot.ts'
      ],
      consumer
    )
    const bundle = await build({
      absWorkingDir: consumer,
      bundle: true,
      write: false,
      metafile: true,
      stdin: {
        resolveDir: consumer,
        contents: `
        import { mountOrthogonalBend } from './pilot.js'
        globalThis.pilot = mountOrthogonalBend(document.querySelector('main'))
      `
      }
    })
    for (const name of names) {
      assert.ok(
        Object.keys(bundle.metafile.inputs).some(
          (file) =>
            file.startsWith('node_modules/') && file.includes(name + '/dist/')
        ),
        name
      )
    }

    const browser = await chromium.launch()
    try {
      for (const [width, deviceScaleFactor] of [
        [820, 1],
        [375, 2]
      ]) {
        const page = await browser.newPage({
          viewport: { width, height: 650 },
          deviceScaleFactor
        })
        try {
          const failures = []
          page.on('pageerror', (error) => failures.push(error.message))
          await page.route('**/*', (route) => {
            failures.push('Unexpected request: ' + route.request().url())
            return route.abort()
          })
          await page.setContent('<main style="max-width:44rem"></main>')
          await page.addScriptTag({ content: bundle.outputFiles[0].text })
          await verify(page)
          assert.deepEqual(failures, [])
          log(
            `Orthogonal bend pilot passed Chromium at ${width}px, DPR ${deviceScaleFactor}.`
          )
        } finally {
          await page.close()
        }
      }
    } finally {
      await browser.close()
    }
  },
  { consumerDependencies: [...names, 'typescript'] }
)

async function verify(page) {
  const handle = page.getByRole('button', { name: 'Preview orthogonal bend' })
  const cancel = page.getByRole('button', { name: 'Cancel preview' })
  const confirm = page.getByRole('button', { name: 'Confirm bend' })
  const overlay = page.locator('[data-preview]')
  await expect(handle).toBeVisible()
  await expect(overlay).toHaveCSS('pointer-events', 'none')
  const read = () => page.evaluate(() => globalThis.pilot.inspect())
  const drawn = () =>
    overlay.evaluate((canvas) => {
      const pixels = canvas
        .getContext('2d')
        .getImageData(0, 0, canvas.width, canvas.height).data
      return pixels.some((value, index) => index % 4 === 3 && value !== 0)
    })
  const original = await read()
  assert.deepEqual(original.selection, ['handoff'])
  assert.equal(original.originalHit, 'handoff')
  assert.equal(original.bendHit, null)
  assert.equal(original.draft, null)
  assert.equal(await drawn(), false)

  await handle.click()
  const pointerDraft = await read()
  assert.deepEqual(pointerDraft.draft, { x: 248, y: 44 })
  assert.deepEqual(pointerDraft, { ...original, draft: pointerDraft.draft })
  assert.equal(await drawn(), true)
  await cancel.click()
  assert.deepEqual(await read(), original)
  assert.equal(await drawn(), false)
  await expect(handle).toBeFocused()

  await page.keyboard.press('Enter')
  assert.deepEqual(await read(), pointerDraft)
  await confirm.focus()
  await page.keyboard.press('Escape')
  assert.deepEqual(await read(), original)
  assert.equal(await drawn(), false)
  await expect(handle).toBeFocused()
  await expect(confirm).toBeDisabled()

  await page.keyboard.press('Space')
  await confirm.press('Enter')
  await expect(page.getByRole('status')).toHaveText('Bend confirmed.')
  assert.equal(await drawn(), false)
  const committed = await read()
  assert.equal(committed.draft, null)
  assert.equal(committed.graph.version, original.graph.version + 1)
  assert.deepEqual(committed.graph.nodes, original.graph.nodes)
  assert.deepEqual(committed.selection, original.selection)
  assert.deepEqual(
    committed.graph.edges,
    original.graph.edges.map((edge) => ({
      ...edge,
      attributes: { ...edge.attributes, bends: [pointerDraft.draft] }
    }))
  )
  assert.equal(committed.originalHit, null)
  assert.equal(committed.bendHit, 'handoff')
  assert.notEqual(committed.png, original.png)
  assert.notEqual(committed.svg, original.svg)

  const points = await page.evaluate((svg) => {
    const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml')
    const path = parsed.querySelector('path[fill="none"]')
    return path
      ?.getAttribute('d')
      .match(/-?\d+(?:\.\d+)?/g)
      .map(Number)
  }, committed.svg)
  assert.equal(points?.length, 6)
  const [x0, y0, x1, y1, x2, y2] = points
  assert.ok(x0 < x1 && y1 < y2)
  assert.equal(y0, y1)
  assert.equal(x1, x2)
}
