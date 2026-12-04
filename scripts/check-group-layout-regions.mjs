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
  const canvas = graph.locator('canvas')
  const headers = page.getByRole('group', { name: 'Graph groups' })
  const state = page.locator('#layout-status')
  const selection = page.locator('#selection')
  const nestedControl = page.getByLabel('Nest the routing relays')
  const reopen = page.getByRole('button', { name: 'Reopen selected group' })
  const arrange = page.getByRole('button', { name: 'Apply in regions' })
  const groupButton = (name) =>
    headers.getByRole('button', { name, exact: true })
  const read = async () =>
    JSON.parse(await page.locator('#evidence').textContent())
  const results = []

  for (const width of [1280, 768, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(origin)
    await expect(state).toHaveText('force-in-group-regions · 12 nodes')
    for (const mode of ['force', 'hierarchical']) {
      await page.getByLabel('Layout', { exact: true }).selectOption(mode)
      if (width === 1280) {
        await nestedControl.uncheck()
        await page.getByRole('button', { name: 'Layout whole graph' }).click()
        await expect(state).toHaveText(mode + '-whole-graph · 12 nodes')
        const baseline = await read()
        assert.equal(baseline.nodes.length, 12)
        assert.ok(
          baseline.collisions.length > 0,
          'Expected whole-graph collisions'
        )
        results.push({ width, mode, scenario: 'whole graph', ...baseline })
      }

      for (const nested of [false, true]) {
        await nestedControl.setChecked(nested)
        await arrange.click()
        await expect(state).toHaveText(mode + '-in-group-regions · 12 nodes')
        const result = await read()
        const context = mode + '/' + width + '/' + (nested ? 'nested' : 'flat')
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
        const stage = await canvas.boundingBox()
        for (const label of [
          'Routing',
          'Edge',
          'Storage',
          ...(nested ? ['Routing relays'] : [])
        ]) {
          const header = groupButton(label)
          await expect(header).toBeInViewport({ ratio: 1 })
          const bounds = await header.boundingBox()
          assert.ok(
            bounds.y + bounds.height <= stage.y,
            context + ': header covers stage'
          )
        }

        const nodeHits = []
        for (const { id, label, screen } of result.nodes) {
          await canvas.click({ position: screen })
          await expect(selection, context + ': node ' + id).toHaveAttribute(
            'data-hit-id',
            id
          )
          await expect(selection).toHaveText('Node ' + label)
          nodeHits.push(id)
        }
        assert.ok(nodeHits.includes('edge-3'))
        const incident = result.edges.find(({ id }) => id === 'link-5')
        assert.ok(incident, 'Expected the edge leading to edge-3')
        for (const position of incident.samples) {
          await canvas.click({ position })
          if ((await selection.getAttribute('data-hit-id')) === incident.id)
            break
        }
        await expect(selection, context + ': incident link-5').toHaveText(
          'Edge link-5'
        )

        const id = nested ? 'routing-relays' : 'routing'
        const name = nested ? 'Routing relays' : 'Routing'
        const target = result.frames.find((frame) => frame.id === id).screen
        await groupButton('Storage').press('Space')
        await expect(selection).toHaveText('Group Storage')
        const framePoints = [0.2, 0.5, 0.8].flatMap((fraction) => {
          const x = target.minX + fraction * (target.maxX - target.minX)
          const y = target.minY + fraction * (target.maxY - target.minY)
          return [
            { x: target.minX - 2, y },
            { x: target.maxX + 2, y },
            { x, y: target.minY - 2 },
            { x, y: target.maxY + 2 }
          ]
        })
        for (const position of framePoints) {
          await canvas.click({ position })
          if ((await selection.getAttribute('data-hit-id')) === id) break
        }
        await expect(selection, context + ': frame border').toHaveText(
          'Group ' + name
        )
        const header = groupButton(name)
        await expect(header).toHaveAttribute('aria-pressed', 'true')
        await groupButton('Edge').press('Enter')
        await expect(selection).toHaveText('Group Edge')
        await expect(header).toHaveAttribute('aria-pressed', 'false')
        await header.press('Enter')
        await expect(selection).toHaveText('Group ' + name)
        await reopen.click()
        await expect(state).toHaveText(
          'Reopened ' + id + ' · known-positions-preserved'
        )
        assert.deepEqual(
          await read(),
          result,
          'Reopen should preserve geometry and viewport.'
        )

        results.push({
          width,
          mode,
          scenario: nested ? 'nested regions' : 'flat regions',
          nodeHits,
          incidentEdgeHit: incident.id,
          frameHit: id,
          ...result
        })
        if (evidenceDir)
          await graph.screenshot({
            path: path.join(
              evidenceDir,
              width + '-' + mode + (nested ? '-nested' : '-flat') + '.png'
            )
          })
      }
    }
  }

  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto(origin + '/?wideCards=1')
  await expect(state).toHaveText('hierarchical-in-group-regions · 12 nodes')
  await groupButton('Edge').click()
  const wide = await read()
  const rejectNested = async () => {
    const before = await read()
    await nestedControl.check()
    await arrange.click()
    await expect(state).toContainText(
      'The layout exceeds the region for Routing relays.'
    )
    await expect(nestedControl).not.toBeChecked()
    await expect(groupButton('Routing relays')).toHaveCount(0)
    await expect(groupButton('Edge')).toHaveAttribute('aria-pressed', 'true')
    await expect(selection).toHaveText('Group Edge')
    await expect(reopen).toBeEnabled()
    assert.deepEqual(
      await read(),
      before,
      'Rejection changed the committed frame or graph.'
    )
  }
  await rejectNested()
  await page.setViewportSize({ width: 768, height: 900 })
  await expect
    .poll(async () => (await read()).viewport.width)
    .toBeLessThan(wide.viewport.width)
  const resized = await read()
  assert.deepEqual(
    resized.nodes.map(({ position }) => position),
    wide.nodes.map(({ position }) => position)
  )
  assert.equal(resized.sourceVersion, wide.sourceVersion)
  await rejectNested()
  await reopen.click()
  await expect(state).toHaveText('Reopened edge · known-positions-preserved')
  assert.deepEqual(
    await read(),
    resized,
    'Reopen should retain the resized committed state.'
  )
  await arrange.click()
  await expect(state).toHaveText('hierarchical-in-group-regions · 12 nodes')
  assert.deepEqual(
    (await read()).frames.map(({ id }) => id),
    ['routing', 'edge', 'storage']
  )
  const rejectedWideCards = {
    width: 230,
    resize: [1280, 768],
    selectionPreserved: true,
    reopened: true,
    restarted: true
  }

  const rejectedGroupings = []
  await page.setViewportSize({ width: 1280, height: 900 })
  for (const [fault, diagnostic] of [
    ['identity', 'Synthetic group ID collides with source identity.'],
    ['member', 'Invalid group member ID in routing-relays.']
  ]) {
    await page.goto(origin + '/?groupingFault=' + fault)
    await expect(state).toHaveText('force-in-group-regions · 12 nodes')
    for (const mode of ['force', 'hierarchical']) {
      await page.getByLabel('Layout', { exact: true }).selectOption(mode)
      await arrange.click()
      await expect(state).toHaveText(mode + '-in-group-regions · 12 nodes')
      await groupButton('Edge').press('Enter')
      await expect(selection).toHaveText('Group Edge')
      const old = await read()
      const pixels = await canvas.screenshot()
      await nestedControl.check()
      await arrange.focus()
      await page.keyboard.press('Enter')
      await expect(state).toHaveText(diagnostic)
      await expect(arrange).toBeFocused()
      await expect(nestedControl).not.toBeChecked()
      await expect(groupButton('Routing relays')).toHaveCount(0)
      await expect(groupButton('Edge')).toHaveAttribute('aria-pressed', 'true')
      await expect(selection).toHaveText('Group Edge')
      await expect(reopen).toBeEnabled()
      assert.deepEqual(
        await read(),
        old,
        'Rejected group view published changes'
      )
      assert.deepEqual(
        await canvas.screenshot(),
        pixels,
        'Rejection changed Canvas pixels'
      )
      await reopen.click()
      await expect(state).toHaveText(
        'Reopened edge · known-positions-preserved'
      )
      assert.deepEqual(await read(), old)
      await arrange.click()
      await expect(state).toHaveText(mode + '-in-group-regions · 12 nodes')
      rejectedGroupings.push({
        fault,
        mode,
        diagnostic,
        sourceVersion: old.sourceVersion,
        pixelsUnchanged: true,
        focusRetained: true,
        reopened: true,
        restarted: true
      })
    }
  }

  assert.deepEqual(errors, [])
  assert.deepEqual(external, [])
  const report = {
    chromium: browser.version(),
    results,
    rejectedWideCards,
    rejectedGroupings
  }
  if (evidenceDir)
    await writeFile(
      path.join(evidenceDir, 'browser.json'),
      JSON.stringify(report, null, 2) + '\n'
    )
  process.stdout.write(
    JSON.stringify(
      results.map(
        ({
          width,
          mode,
          scenario,
          collisions,
          frames,
          nested,
          nodeHits,
          incidentEdgeHit
        }) => ({
          width,
          mode,
          scenario,
          collisions: collisions.length,
          contained: frames.reduce((sum, frame) => sum + frame.contained, 0),
          nested,
          nodeHits: nodeHits?.length,
          incidentEdgeHit
        })
      ),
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
