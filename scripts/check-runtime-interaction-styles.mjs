import assert from 'node:assert/strict'
import { copyFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { build } from 'esbuild'
import { chromium } from '@playwright/test'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const baseline = process.argv.includes('--baseline')
const evidence = await withPackedConsumer(
  root,
  async ({ consumer, run }) => {
    await copyFile(
      path.join(
        root,
        'apps/storybook/src/recipes/runtime-interaction-styles.ts'
      ),
      path.join(consumer, 'recipe.ts')
    )
    if (!baseline)
      await copyFile(
        path.join(root, 'scripts/runtime-interaction-palette-fixture.ts'),
        path.join(consumer, 'region.ts')
      )
    await writeFile(
      path.join(consumer, 'entry.ts'),
      baseline
        ? "export * from './recipe.js'"
        : "export * from './recipe.js'; export * from './region.js'"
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
        await page.setContent('<main style="width:660px;height:320px"></main>')
        await page.addScriptTag({ content: bundle.outputFiles[0].text })
        const rendering = await page.evaluate(check, baseline)
        checks.push(
          baseline ? rendering : { ...rendering, ...(await checkRegions(page)) }
        )
        await page.close()
      }
      return { chromium: browser.version(), baseline, checks }
    } finally {
      await browser.close()
    }
  },
  {
    consumerDependencies: [
      '@graphspotlight/core',
      '@graphspotlight/engine',
      '@graphspotlight/layouts',
      '@graphspotlight/interactions',
      '@graphspotlight/renderer',
      '@dagrejs/dagre',
      'd3-force',
      'typescript'
    ]
  }
)
assert.deepEqual(
  evidence.checks.map(({ dpr }) => dpr),
  [1, 2]
)
process.stdout.write(JSON.stringify(evidence, null, 2) + '\n')

async function check(baseline) {
  const {
    sdk,
    document,
    devicePixelRatio,
    CanvasRenderingContext2D,
    DOMParser,
    requestAnimationFrame
  } = globalThis
  const { engine, renderer, setPalette, destroy } =
    sdk.mountRuntimeInteractionStyles(document.querySelector('main'))
  const expected = (actual, value, step) => {
    if (JSON.stringify(actual) !== JSON.stringify(value))
      throw new Error(step + ': ' + JSON.stringify({ actual, value }))
  }
  const widths = new Map()
  const fills = new Map()
  const context = CanvasRenderingContext2D.prototype
  const stroke = context.stroke
  const fillText = context.fillText
  context.stroke = function (...args) {
    const width = this.lineWidth
    const scale = this.getTransform().a
    widths.set(this.strokeStyle, { width, backing: width * scale })
    return Reflect.apply(stroke, this, args)
  }
  context.fillText = function (text, ...args) {
    fills.set(text, this.fillStyle)
    return Reflect.apply(fillText, this, [text, ...args])
  }
  const waitForPaint = () =>
    new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))
    )
  const svg = () =>
    new DOMParser().parseFromString(renderer.exportSvg().svg, 'image/svg+xml')
  // The glow below an active edge is a wider path of the same color.
  const edgeWidth = (color, at = 0) => {
    const path = svg().querySelectorAll(
      'path[fill="none"][stroke="' + color + '"]:not([opacity="0.24"])'
    )[at]
    return path ? Number(path.getAttribute('stroke-width')) : null
  }
  const renderedZooms = []
  for (const zoom of [0.5, 1, 2]) {
    engine.setViewport({ zoom, center: { x: 14, y: -3 } })
    widths.clear()
    await waitForPaint()
    // The startup palette supplies only the selected edge color.
    expected(
      widths.get('#7c2d12'),
      { width: 2.5, backing: 2.5 * devicePixelRatio },
      'Canvas CSS width'
    )
    expected(edgeWidth('#7c2d12'), 2.5, 'inherited SVG CSS width')
    expected(edgeWidth('#1d3fc4'), 2, 'default hover width')
    expected(edgeWidth('#1d3fc4', 1), 2.25, 'default highlight width')
    renderedZooms.push(zoom)
  }
  expected(
    typeof engine.setInteractionStyles,
    baseline ? 'undefined' : 'function',
    'setter availability'
  )
  if (!baseline) {
    engine.setViewport({ zoom: 1 })
    await waitForPaint()
    const interaction = engine.getInteractionState()
    const viewport = engine.getViewport()
    const source = engine.snapshot()
    const canvas = document.querySelector('canvas')
    widths.clear()
    fills.clear()
    setPalette('merge')
    await waitForPaint()
    for (const [color, width, text, fill] of [
      ['#b91c1c', 5, 'Selected', '#991b1b'],
      ['#1d4ed8', 4, 'Hovered', '#1e40af'],
      ['#047857', 6, 'Highlighted', '#065f46']
    ]) {
      expected(
        widths.get(color),
        { width, backing: width * devicePixelRatio },
        text + ' Canvas stroke'
      )
      expected(edgeWidth(color), width, text + ' SVG stroke')
      for (const owner of ['node', 'edge'])
        expected(fills.get(text + ' ' + owner), fill, text + ' Canvas label')
    }
    setPalette('replace')
    await waitForPaint()
    expected(edgeWidth('#b91c1c'), 5, 'replace keeps explicit stroke')
    expected(edgeWidth('#1d3fc4'), null, 'replace omits default hover')
    expected(edgeWidth('#1d3fc4', 1), null, 'replace omits default highlight')
    const beforeInvalid = renderer.exportSvg().svg
    let invalidRejected = false
    try {
      engine.setInteractionStyles({
        selection: { node: { stroke: '#ff0000' } },
        hover: { edge: { strokeWidth: -1 } }
      })
    } catch (error) {
      invalidRejected = error instanceof TypeError
    }
    expected(invalidRejected, true, 'invalid width rejected')
    expected(
      renderer.exportSvg().svg === beforeInvalid,
      true,
      'failed setter leaves paint'
    )
    const selectedEdgePoint = {
      x: viewport.width / 2 - viewport.center.x,
      y: viewport.height / 2 - 65 - viewport.center.y
    }
    expected(
      engine.pick(selectedEdgePoint)?.type,
      'edge',
      'selected edge is pickable'
    )
    engine.setInteractionStyles(
      {
        selection: { edge: { visible: false }, label: { visible: false } }
      },
      'replace'
    )
    await waitForPaint()
    const labels = [...svg().querySelectorAll('text')].map(
      (text) => text.textContent
    )
    expected(
      labels.includes('Selected edge'),
      false,
      'selected edge label hidden'
    )
    expected(
      labels.includes('Selected node'),
      false,
      'selected node label hidden'
    )
    expected(
      engine.pick(selectedEdgePoint)?.type,
      'canvas',
      'hidden edge cannot be picked'
    )
    setPalette('reset')
    await waitForPaint()
    expected(edgeWidth('#7c2d12'), 2.5, 'reset restores constructor palette')
    expected(edgeWidth('#1d3fc4'), 2, 'reset restores default hover')
    expected(
      engine.getInteractionState() === interaction,
      true,
      'interaction identity'
    )
    expected(engine.getViewport() === viewport, true, 'pan/zoom identity')
    expected(engine.snapshot(), source, 'source data and version')
    expected(
      document.querySelector('canvas') === canvas,
      true,
      'mounted Canvas identity'
    )
  }
  destroy()
  return { dpr: devicePixelRatio, renderedZooms, initialSelectionWidth: 3 }
}

async function checkRegions(page) {
  await page.evaluate(() => {
    globalThis.paletteFixture = globalThis.sdk.mountRegionPalette(
      globalThis.document.querySelector('main')
    )
  })
  const surface = await page.locator('main').boundingBox()
  assert.ok(surface)
  const cases = []
  for (const [mode, overlay] of [
    ['merge'],
    ['replace'],
    ['reset'],
    ['geometry'],
    ['invalid'],
    ['merge', 'label'],
    ['replace', 'label'],
    ['reset', 'label'],
    ['merge', 'labelInsets'],
    ['replace', 'labelInsets'],
    ['reset', 'labelInsets'],
    ['replace', 'node'],
    ['replace', 'edge'],
    ['replace', 'arrow'],
    ['merge', 'dragEdge'],
    ['reset', 'dragEdge']
  ]) {
    const context = `${mode}/${overlay ?? 'plain'}`
    await page.evaluate(
      ([mode, overlay]) => globalThis.paletteFixture.prepare(mode, overlay),
      [mode, overlay]
    )
    await page.keyboard.down('Shift')
    await page.mouse.move(surface.x + 110, surface.y + 65)
    await page.mouse.down()
    await page.mouse.move(surface.x + 550, surface.y + 250, { steps: 5 })
    assert.equal(
      await page.evaluate(
        () => globalThis.paletteFixture.regionResult().region?.phase
      ),
      'updated'
    )
    const { updates, paints } = await page.evaluate(
      async ([mode, overlay]) => {
        const frames = () =>
          new Promise((resolve) =>
            globalThis.requestAnimationFrame(() =>
              globalThis.requestAnimationFrame(resolve)
            )
          )
        await frames()
        const before = globalThis.paletteFixture.paintCount()
        const updates = [
          globalThis.paletteFixture.repeat(mode, overlay),
          globalThis.paletteFixture.repeat(mode, overlay)
        ]
        await frames()
        return {
          updates,
          paints: globalThis.paletteFixture.paintCount() - before
        }
      },
      [mode, overlay]
    )
    await page.mouse.up()
    await page.keyboard.up('Shift')
    const { region, nodes } = await page.evaluate(() =>
      globalThis.paletteFixture.regionResult()
    )
    if (mode === 'geometry') {
      assert.equal(updates[0].unchanged, false)
      assert.ok(paints > 0)
      assert.equal(region.phase, 'cancelled')
      assert.equal(region.reason, 'styles-changed')
      assert.deepEqual(nodes, ['0'])
    } else {
      assert.equal(region.phase, 'applied', `${context}, paints=${paints}`)
      assert.equal(paints, 0, context)
      assert.deepEqual(
        updates,
        Array(2).fill({ unchanged: true, rejected: mode === 'invalid' }),
        context
      )
      assert.equal(region.nodeHits, 6, context)
      assert.deepEqual(nodes, ['0', '1', '2', '3', '4', '5'], context)
    }
    cases.push({ mode, overlay, paints, phase: region.phase, nodes, updates })
  }
  const markers = await page.evaluate(() => {
    const result = globalThis.paletteFixture.markers()
    globalThis.paletteFixture.destroy()
    return result
  })
  assert.deepEqual(markers, {
    theme: { shape: 'diamond', size: 23 },
    size: { shape: 'triangle', size: 17 },
    shape: { shape: 'bar', size: 8 },
    empty: { shape: 'triangle', size: 8 }
  })
  return { regions: cases, markers }
}
