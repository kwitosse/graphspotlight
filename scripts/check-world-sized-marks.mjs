import assert from 'node:assert/strict'
import { copyFile } from 'node:fs/promises'
import { availableParallelism, loadavg } from 'node:os'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import process from 'node:process'
import { build } from 'esbuild'
import { chromium } from '@playwright/test'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const evidence = await withPackedConsumer(
  root,
  async ({ consumer }) => {
    await copyFile(
      path.join(root, 'apps/storybook/src/recipes/world-sized-marks.ts'),
      path.join(consumer, 'recipe.ts')
    )
    const bundle = await build({
      absWorkingDir: consumer,
      stdin: {
        resolveDir: consumer,
        contents: [
          "export { mountWorldSizedMarks } from './recipe.ts'",
          "export { createGraphEngine } from '@graphspotlight/engine'",
          "export { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'"
        ].join('\n')
      },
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
        await page.setContent(
          '<div id="graph" style="width:540px;height:240px"></div>'
        )
        await page.addScriptTag({ content: bundle.outputFiles[0].text })
        checks.push(await page.evaluate(checkCanvas))
        await page.close()
      }
      const page = await browser.newPage({
        deviceScaleFactor: 1,
        viewport: { width: 1240, height: 840 }
      })
      await page.setContent(
        '<div id="graph" style="width:1200px;height:800px"></div>'
      )
      await page.addScriptTag({ content: bundle.outputFiles[0].text })
      const loadBefore = loadavg()
      const performance = await page.evaluate(benchmark)
      return {
        chromium: browser.version(),
        checks,
        benchmark: performance,
        availableParallelism: availableParallelism(),
        loadBefore,
        loadAfter: loadavg()
      }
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
assert.equal(evidence.benchmark.ruleUpdates, 0)
process.stdout.write(JSON.stringify(evidence, null, 2) + '\n')

async function checkCanvas() {
  const {
    document,
    devicePixelRatio,
    CanvasRenderingContext2D,
    DOMParser,
    Image,
    requestAnimationFrame,
    sdk
  } = globalThis
  const eq = (actual, expected, name, epsilon = 1e-4) => {
    if (
      typeof expected === 'number'
        ? !(Math.abs(actual - expected) <= epsilon)
        : actual !== expected
    )
      throw new Error(name + ': ' + actual + ' != ' + expected)
  }
  const surface = document.querySelector('#graph')
  const world = sdk.mountWorldSizedMarks(surface)
  const fonts = new Map()
  const borders = []
  let edge
  const prototype = CanvasRenderingContext2D.prototype
  const stroke = prototype.stroke
  const strokeRect = prototype.strokeRect
  const fillText = prototype.fillText
  prototype.stroke = function (...args) {
    if (this.strokeStyle === '#075985') edge = this.lineWidth
    return Reflect.apply(stroke, this, args)
  }
  prototype.strokeRect = function (...rect) {
    if (this.strokeStyle === '#a16207')
      borders.push({
        x: rect[0],
        y: rect[1],
        w: rect[2],
        h: rect[3],
        border: this.lineWidth
      })
    return strokeRect.apply(this, rect)
  }
  prototype.fillText = function (text, ...args) {
    const transform = this.getTransform()
    const scale = Math.hypot(transform.a, transform.b) / devicePixelRatio
    fonts.set(text, Number(/([\d.]+)px/.exec(this.font)?.[1]) * scale)
    return Reflect.apply(fillText, this, [text, ...args])
  }
  let ruleUpdates = 0
  const setStyleRules = world.engine.setStyleRules.bind(world.engine)
  world.engine.setStyleRules = (...args) => {
    ruleUpdates++
    return setStyleRules(...args)
  }
  world.engine.setAdditionalLabels([
    {
      id: 'store-title',
      ownerId: 'store',
      ownerType: 'node',
      text: 'Store title',
      screenOffset: { x: 0, y: 45 },
      style: { fontSize: 12, backgroundStrokeWidth: 0 }
    },
    {
      id: 'route-title',
      ownerId: 'supply',
      ownerType: 'edge',
      text: 'Route title',
      screenOffset: { x: 0, y: -60 },
      style: { fontSize: 12, backgroundStrokeWidth: 0 }
    }
  ])
  let steps = 0
  let previous = 0
  let worstFontRatioError = 0
  for (let zoom = 0.3; zoom <= 2.6; zoom *= 1.02) {
    fonts.clear()
    world.setZoom(zoom)
    const expected = Math.min(44, Math.max(8, 20 * zoom))
    for (const name of ['Store', 'Hub', 'Supply'])
      eq(fonts.get(name), expected, name + ' font', expected * 0.01)
    for (const name of ['Store title', 'Route title'])
      eq(fonts.get(name), Math.min(44, Math.max(8, 12 * zoom)), name, 0.08)
    if (20 * zoom > 8 && 20 * zoom < 44) {
      const current = fonts.get('Supply')
      if (!(current > previous))
        throw new Error('Font jumped or did not change')
      worstFontRatioError = Math.max(
        worstFontRatioError,
        Math.abs(current / zoom / 20 - 1)
      )
    }
    previous = fonts.get('Supply')
    steps++
  }
  const widths = []
  for (const [zoom, expectedEdge, expectedBorder] of [
    [0.3, 2, 0.9],
    [0.5, 2.5, 1],
    [1, 5, 2],
    [2, 10, 4],
    [2.6, 13, 4.4]
  ]) {
    borders.length = 0
    edge = undefined
    world.setZoom(zoom)
    eq(edge, expectedEdge, 'edge')
    eq(borders.length, 3, 'Canvas borders')
    for (const box of borders) eq(box.border, expectedBorder, 'Canvas border')
    const border = borders.at(-1)
    const point = { x: border.x + border.w / 2, y: border.y + border.h / 2 }
    const hit = world.renderer.pickLabel(point)
    eq(hit?.label.text, 'Supply', 'picked label')
    eq(
      hit.label.bounds.right - hit.label.bounds.left,
      border.w + border.border,
      'label picking width'
    )
    eq(
      hit.label.bounds.bottom - hit.label.bounds.top,
      border.h + border.border,
      'label picking height'
    )
    const svg = new DOMParser().parseFromString(
      world.renderer.exportSvg({ scope: 'viewport' }).svg,
      'image/svg+xml'
    )
    eq(
      Number(
        svg
          .querySelector('path[stroke="#075985"]')
          ?.getAttribute('stroke-width')
      ),
      expectedEdge,
      'SVG edge'
    )
    const backing = [...svg.querySelectorAll('rect[stroke="#a16207"]')].at(-1)
    eq(
      Number(backing?.getAttribute('stroke-width')),
      expectedBorder,
      'SVG border'
    )
    eq(
      Number(backing?.getAttribute('width')),
      border.w,
      'SVG resolved backing width',
      0.001
    )
    const text = [...svg.querySelectorAll('text')].find(
      (text) => text.textContent === 'Supply'
    )
    const transform = text?.getAttribute('transform')
    const scale =
      transform === null ? 1 : Number(/scale\(([^)]+)\)/.exec(transform)?.[1])
    eq(
      Number(text?.getAttribute('font-size')) * scale,
      Math.min(44, Math.max(8, 20 * zoom)),
      'SVG font'
    )
    widths.push({ zoom, edge, border: border.border })
  }
  eq(ruleUpdates, 0, 'style rule updates')
  const edgeOnly = { x: 168, y: 126.25 }
  eq(world.renderer.pick(edgeOnly).type, 'edge', 'pick widened native stroke')
  eq(
    surface.querySelector('canvas').width,
    540 * devicePixelRatio,
    'live backing width'
  )
  world.setZoom(2)
  const live = surface.querySelector('canvas').toDataURL('image/png')
  for (const pixelRatio of [1, 2]) {
    const png = world.renderer.exportImage({ scope: 'viewport', pixelRatio })
    eq(png.width, 540 * pixelRatio, 'PNG width')
    if (pixelRatio === devicePixelRatio)
      eq(
        png.dataUrl === live,
        true,
        'PNG and the live Canvas paint identical pixels'
      )
    const image = new Image()
    image.src = png.dataUrl
    await image.decode()
    const bitmap = document.createElement('canvas')
    bitmap.width = image.width
    bitmap.height = image.height
    const context = bitmap.getContext('2d')
    context.drawImage(image, 0, 0)
    const sampled = context.getImageData(
      168 * pixelRatio,
      110 * pixelRatio,
      1,
      20 * pixelRatio
    ).data
    let edgePixels = 0
    for (let index = 0; index < sampled.length; index += 4)
      if (
        sampled[index] === 7 &&
        sampled[index + 1] === 89 &&
        sampled[index + 2] === 133
      )
        edgePixels++
    eq(edgePixels / pixelRatio, 10, 'decoded PNG edge width', 0.5)
  }
  const animation = world.engine.animateLayoutResult(
    {
      positions: [{ key: 'store', id: 'store', position: { x: -80, y: -16 } }],
      bounds: null
    },
    { durationMs: 300, reducedMotion: false }
  )
  for (let frame = 0; frame < 2; frame++)
    await new Promise((resolve) => requestAnimationFrame(resolve))
  world.setZoom(1.6)
  eq(
    (await animation.finished).status,
    'cancelled',
    'manual zoom retains its layout interruption'
  )
  eq(
    world.engine.store.getNode('store')?.position.y,
    0,
    'interrupted target unpublished'
  )
  eq(world.engine.getViewport().zoom, 1.6, 'manual zoom retained')
  const measured = world.engine.animateLayoutResult(
    {
      positions: [{ key: 'store', id: 'store', position: { x: -88, y: -32 } }],
      bounds: null
    },
    { durationMs: 300, reducedMotion: false }
  )
  for (let frame = 0; frame < 2; frame++)
    await new Promise((resolve) => requestAnimationFrame(resolve))
  world.engine.updateNodeMeasurements([{ id: 'store', width: 32, height: 20 }])
  eq(
    (await measured.finished).status,
    'completed',
    'standalone node measurements retain existing layout behavior'
  )
  eq(
    world.engine.store.getNode('store')?.position.y,
    -32,
    'measured layout reaches its target'
  )
  eq(ruleUpdates, 0, 'style rule updates through animation')
  world.destroy()
  const css = sdk.mountWorldSizedMarks(surface, false)
  borders.length = 0
  css.setZoom(2.6)
  eq(edge, 5, 'default CSS edge')
  eq(fonts.get('Supply'), 20, 'default CSS font')
  eq(borders.at(-1)?.border, 2, 'default CSS border')
  eq(css.renderer.pick(edgeOnly).type, 'canvas', 'CSS native pick tolerance')
  css.destroy()
  return {
    dpr: devicePixelRatio,
    steps,
    ruleUpdates,
    worstFontRatioError,
    widths
  }
}

async function benchmark() {
  const { document, sdk, requestAnimationFrame, performance } = globalThis
  const surface = document.querySelector('#graph')
  surface.style.position = 'relative'
  const samples = []
  let ruleUpdates = 0
  const zooms = []
  for (let zoom = 0.3; zoom <= 2.6; zoom *= 1.02) zooms.push(zoom)
  for (const items of [500, 2000]) {
    const nodes = Array.from({ length: items / 2 }, (_, index) => ({
      id: 'n' + index,
      label: 'Node ' + index,
      position: {
        x: ((index % 40) - 20) * 27,
        y: (Math.floor(index / 40) - 12) * 27
      }
    }))
    const edges = nodes.map(({ id }, index) => ({
      id: 'e' + index,
      source: id,
      target: nodes[(index + 1) % nodes.length].id,
      label: 'Link ' + index
    }))
    const demos = [false, true].map((world) => {
      const host = surface.appendChild(document.createElement('div'))
      host.style.cssText = 'position:absolute;inset:0;visibility:hidden'
      const engine = sdk.createGraphEngine({
        graph: { nodes, edges },
        renderer: new sdk.CanvasGraphRenderer({
          labels: {
            mode: 'automatic',
            minZoom: 0,
            edgeMinZoom: 0,
            ...(world ? { worldSize: { minPixels: 8, maxPixels: 44 } } : {})
          },
          ...(world ? { worldEdgeStroke: { minPixels: 2 } } : {})
        }),
        viewport: sdk.createViewport({ width: 1200, height: 800 }),
        theme: {
          label: {
            fontSize: 18,
            backgroundFill: '#fff',
            backgroundStroke: '#a16207',
            backgroundStrokeWidth: 2,
            backgroundPadding: 4
          },
          edge: { strokeWidth: 5 }
        }
      })
      const setStyleRules = engine.setStyleRules.bind(engine)
      engine.setStyleRules = (...args) => {
        ruleUpdates++
        return setStyleRules(...args)
      }
      engine.mount(host)
      engine.render()
      return { engine, host }
    })
    const times = [[], []]
    const intervals = [[], []]
    for (let run = -2; run < 6; run++)
      for (const mode of run % 2 === 0 ? [0, 1] : [1, 0]) {
        const { engine, host } = demos[mode]
        host.style.visibility = 'visible'
        let frame = await new Promise((resolve) =>
          requestAnimationFrame(resolve)
        )
        for (const zoom of zooms) {
          const start = performance.now()
          engine.setViewport({ zoom })
          engine.render()
          const elapsed = performance.now() - start
          const next = await new Promise((resolve) =>
            requestAnimationFrame(resolve)
          )
          if (run >= 0) {
            times[mode].push(elapsed)
            intervals[mode].push(next - frame)
          }
          frame = next
        }
        host.style.visibility = 'hidden'
      }
    const stats = (values) => {
      values.sort((a, b) => a - b)
      return {
        medianMs: values[Math.floor(values.length / 2)],
        p95Ms: values[Math.ceil(values.length * 0.95) - 1]
      }
    }
    const baseline = stats(times[0])
    const world = stats(times[1])
    const frames = (values) => ({
      ...stats(values),
      slow: values.filter((ms) => ms > 20).length,
      total: values.length
    })
    samples.push({
      items,
      baseline,
      world,
      overhead: world.medianMs / baseline.medianMs - 1,
      frameIntervals: {
        baseline: frames(intervals[0]),
        world: frames(intervals[1])
      }
    })
    demos.forEach(({ engine }) => engine.destroy())
    surface.replaceChildren()
  }
  return {
    warmupSweepsPerMode: 2,
    measuredSweepsPerMode: 6,
    stepsPerSweep: zooms.length,
    slowFrameThresholdMs: 20,
    ruleUpdates,
    scope:
      'Synchronous camera update and Canvas drawing plus browser requestAnimationFrame intervals.',
    samples
  }
}
