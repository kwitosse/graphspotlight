import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { chromium, expect } from '@playwright/test'
import { build, preview } from 'vite'
import { bundleNotices } from './bundle-notices.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const evidenceDir = process.argv[2] && path.resolve(process.argv[2])
const installed = process.argv[3] && path.resolve(process.argv[3])
const example =
  installed || path.join(root, 'examples/vanilla/group-layout-regions')
const outDir = installed
  ? path.join(installed, 'dist')
  : path.join(root, 'dist/examples/vanilla/group-layout-regions')
if (evidenceDir) await mkdir(evidenceDir, { recursive: true })
await build({
  root: example,
  ...(installed
    ? { configFile: false, plugins: [bundleNotices()] }
    : {
        configFile: path.join(
          root,
          'examples/shared/layout-updates.vite.config.ts'
        )
      }),
  base: './',
  build: { outDir, emptyOutDir: true }
})
const server = await preview({
  root: example,
  configFile: false,
  build: { outDir },
  preview: { host: '127.0.0.1', port: 0 }
})
let browser
try {
  browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  page.setDefaultTimeout(6000)
  const errors = []
  const external = []
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/*', (route) => {
    if (new URL(route.request().url()).origin === origin)
      return route.continue()
    external.push(route.request().url())
    return route.abort()
  })
  await page.goto(origin)
  await expect(
    page.getByRole('heading', { name: 'Lay out graph groups in regions' })
  ).toBeVisible()
  const graph = page.getByRole('region', { name: 'Service graph' })
  const state = page.locator('#layout-status')
  const selection = page.locator('#selection')
  const read = async () =>
    JSON.parse(await page.locator('#evidence').textContent())
  const results = []

  for (const mode of ['force', 'hierarchical']) {
    await page.getByLabel('Layout', { exact: true }).selectOption(mode)
    await page.getByLabel('Nest the routing relays').uncheck()
    await page.getByRole('button', { name: 'Layout whole graph' }).click()
    await expect(state).toHaveText(mode + '-whole-graph · 12 nodes')
    const baseline = await read()
    assert.equal(baseline.nodes.length, 12)
    assert.ok(
      baseline.collisions.length > 0,
      'The fixture must expose the global layout boundary.'
    )
    results.push({ mode, scenario: 'whole graph', ...baseline })
    if (evidenceDir)
      await graph.screenshot({
        path: path.join(evidenceDir, mode + '-global.png')
      })

    for (const nested of [false, true]) {
      await page.getByLabel('Nest the routing relays').setChecked(nested)
      await page.getByRole('button', { name: 'Apply in regions' }).click()
      await expect(state).toHaveText(mode + '-in-group-regions · 12 nodes')
      const result = await read()
      assert.equal(result.nodes.length, 12)
      assert.deepEqual(result.collisions, [])
      assert.ok(result.frames.every(({ inRegion }) => inRegion))
      assert.deepEqual(
        result.frames.map(({ members, contained }) => [members, contained]),
        nested
          ? [
              [4, 4],
              [4, 4],
              [4, 4],
              [2, 2]
            ]
          : [
              [4, 4],
              [4, 4],
              [4, 4]
            ]
      )
      assert.deepEqual(
        result.nested,
        nested ? [{ id: 'routing-relays', contained: true }] : []
      )
      const canvas = graph.locator('canvas')
      const stage = await canvas.boundingBox()
      for (const label of [
        'Routing',
        'Edge',
        'Storage',
        ...(nested ? ['Routing relays'] : [])
      ]) {
        const title = graph.getByRole('button', { name: label, exact: true })
        await expect(title).toBeInViewport({ ratio: 1 })
        const header = await title.boundingBox()
        for (const { screen, width, height } of result.nodes) {
          const x = stage.x + screen.x
          const y = stage.y + screen.y
          assert.ok(
            header.x + header.width <= x - width / 2 ||
              x + width / 2 <= header.x ||
              header.y + header.height <= y - height / 2 ||
              y + height / 2 <= header.y,
            `The ${label} header covers a node body.`
          )
        }
      }
      const id = nested ? 'routing-relays' : 'routing'
      const name = nested ? 'Routing relays' : 'Routing'
      await graph.locator(`[data-group-id="${id}"] [data-side="right"]`).click()
      await expect(selection).toHaveText('Group ' + name)
      const header = graph.getByRole('button', { name, exact: true })
      await expect(header).toHaveAttribute('aria-pressed', 'true')
      await graph
        .getByRole('button', { name: 'Edge', exact: true })
        .press('Enter')
      await expect(selection).toHaveText('Group Edge')
      await expect(header).toHaveAttribute('aria-pressed', 'false')
      await header.press('Enter')
      await expect(selection).toHaveText('Group ' + name)
      await page.getByRole('button', { name: 'Reopen selected group' }).click()
      await expect(state).toHaveText(
        'Reopened ' + id + ' · known-positions-preserved'
      )
      assert.deepEqual(
        await read(),
        result,
        'Reopen should preserve geometry and viewport.'
      )

      const node = result.nodes.find(({ id }) => id === 'routing-1')
      await canvas.click({ position: node.screen })
      await expect(selection).toHaveText('Node Gate')
      results.push({
        mode,
        scenario: nested ? 'nested regions' : 'flat regions',
        ...result
      })
      if (evidenceDir)
        await graph.screenshot({
          path: path.join(
            evidenceDir,
            mode + (nested ? '-nested' : '-flat') + '.png'
          )
        })
    }
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(external, [])
  const report = { chromium: browser.version(), results }
  if (evidenceDir)
    await writeFile(
      path.join(evidenceDir, 'browser.json'),
      JSON.stringify(report, null, 2) + '\n'
    )
  process.stdout.write(
    JSON.stringify(
      results.map(({ mode, scenario, collisions, frames, nested }) => ({
        mode,
        scenario,
        collisions: collisions.length,
        contained: frames.reduce((sum, frame) => sum + frame.contained, 0),
        nested
      })),
      null,
      2
    ) + '\n'
  )
} finally {
  try {
    await browser?.close()
  } finally {
    await server.close()
  }
}
