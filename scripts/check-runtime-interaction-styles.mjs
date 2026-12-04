import assert from 'node:assert/strict'
import { copyFile } from 'node:fs/promises'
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
  async ({ consumer }) => {
    await copyFile(
      path.join(
        root,
        'apps/storybook/src/recipes/runtime-interaction-styles.ts'
      ),
      path.join(consumer, 'recipe.ts')
    )
    const bundle = await build({
      absWorkingDir: consumer,
      entryPoints: ['recipe.ts'],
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
        checks.push(await page.evaluate(check, baseline))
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
      '@graphspotlight/renderer',
      '@dagrejs/dagre',
      'd3-force'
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
  const edgeWidth = (color) => {
    const path = svg().querySelector('path[stroke="' + color + '"]')
    return path === null ? null : Number(path.getAttribute('stroke-width'))
  }
  const renderedZooms = []
  for (const zoom of [0.5, 1, 2]) {
    engine.setViewport({ zoom, center: { x: 14, y: -3 } })
    widths.clear()
    await waitForPaint()
    // The startup palette supplies only the selected edge color.
    expected(
      widths.get('#7c2d12'),
      { width: 3, backing: 3 * devicePixelRatio },
      'Canvas CSS width'
    )
    expected(edgeWidth('#7c2d12'), 3, 'inherited SVG CSS width')
    expected(edgeWidth('#0284c7'), 2, 'default hover width')
    expected(edgeWidth('#0f766e'), 4, 'default highlight width')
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
    expected(edgeWidth('#0284c7'), null, 'replace omits default hover')
    expected(edgeWidth('#0f766e'), null, 'replace omits default highlight')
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
    expected(edgeWidth('#7c2d12'), 3, 'reset restores constructor palette')
    expected(edgeWidth('#0284c7'), 2, 'reset restores default hover')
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
