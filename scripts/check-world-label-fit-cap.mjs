import assert from 'node:assert/strict'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { chromium } from '@playwright/test'
import { build } from 'esbuild'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
await withPackedConsumer(root, ({ consumer }) => checkInstalled(consumer), {
  sdkTarballDirectory: process.env.GRAPHORA_SDK_TARBALLS,
  consumerDependencies: [
    '@graphspotlight/core',
    '@graphspotlight/engine',
    '@graphspotlight/renderer',
    '@graphspotlight/layouts',
    '@dagrejs/dagre',
    'd3-force'
  ]
})

async function checkInstalled(consumer) {
  const { outputFiles } = await build({
    stdin: {
      resolveDir: consumer,
      contents: [
        "export { createGraphEngine } from '@graphspotlight/engine'",
        "export { CanvasGraphRenderer } from '@graphspotlight/renderer'"
      ].join('\n')
    },
    bundle: true,
    tsconfigRaw: { compilerOptions: {} },
    format: 'iife',
    globalName: 'sdk',
    write: false
  })
  const browser = await chromium.launch()
  const cases = []
  try {
    for (const dpr of [1, 2]) {
      const page = await browser.newPage({ deviceScaleFactor: dpr })
      try {
        await page.setContent('<main style="width:540px;height:360px"></main>')
        await page.addScriptTag({ content: outputFiles[0].text })
        for (const [worldLabels, worldEdges, hiddenLive, minZoom] of [
          [false, false, false, 0.1],
          [true, false, false, 0.1],
          [true, true, false, 0.1],
          [true, true, true, 0.1],
          [true, true, false, 4.5]
        ]) {
          cases.push({
            dpr,
            worldLabels,
            worldEdges,
            hiddenLive,
            minZoom,
            ...(await page.evaluate(probe, {
              worldLabels,
              worldEdges,
              hiddenLive,
              minZoom
            }))
          })
        }
      } finally {
        await page.close()
      }
    }
    process.stdout.write(
      JSON.stringify({ chromium: browser.version(), cases }, null, 2) + '\n'
    )
    for (const sample of cases) {
      const {
        configured,
        measured,
        native,
        samePaintAtConfiguredTarget,
        dpr,
        worldLabels,
        worldEdges,
        hiddenLive,
        minZoom
      } = sample
      const context = JSON.stringify({
        dpr,
        worldLabels,
        worldEdges,
        hiddenLive,
        minZoom
      })
      assert.equal(samePaintAtConfiguredTarget, true, context)
      assert.deepEqual(configured.before, measured.before, context)
      assert.ok(configured.constraints?.panExtent, context)
      assert.deepEqual(configured.constraints, measured.constraints, context)
      assert.deepEqual(configured.padding, measured.padding, context)
      for (const result of [configured, measured]) {
        assert.deepEqual(result.fitLabels, ['MMMM'], context)
        assert.equal(result.liveLabelInk, !hiddenLive, context)
        assert.equal(result.painted.labelInk, true, context)
        assert.deepEqual(result.before, result.afterRead, context)
        assert.deepEqual(result.applied, result.target, context)
        assert.equal(result.labelPixels, worldLabels ? 44 : 20, context)
        assert.ok(
          Object.values(result.remaining).every((value) => value >= -1 / dpr),
          context
        )
      }
      assert.ok(
        Math.abs(configured.target.zoom - measured.target.zoom) < 1e-6,
        `${context} selected ${configured.target.zoom}, measured fit gives ${measured.target.zoom}`
      )
      assert.equal(native.finished, 'completed', context)
      assert.ok(native.intermediateFrames > 0, context)
      assert.deepEqual(native.viewport, configured.target, context)
      assert.deepEqual(native.painted, configured.painted, context)
      assert.equal(native.sameLivePaint, true, context)
      assert.equal(native.sameFitPaint, true, context)
      if (minZoom === 4.5) {
        assert.ok(native.viewport.zoom < minZoom, context)
        assert.equal(native.viewport.minZoom, native.viewport.zoom, context)
      }
    }
  } finally {
    await browser.close()
  }
}

async function probe({ worldLabels, worldEdges, hiddenLive, minZoom }) {
  const {
    document,
    DOMParser,
    CanvasRenderingContext2D,
    devicePixelRatio,
    sdk
  } = globalThis
  const surface = document.querySelector('main')
  const options = {
    labels: {
      mode: hiddenLive ? 'automatic' : 'all',
      minZoom: 7,
      ...(worldLabels ? { worldSize: { minPixels: 8, maxPixels: 44 } } : {})
    },
    ...(worldEdges ? { worldEdgeStroke: { minPixels: 2 } } : {})
  }
  let latestSnapshot
  let observedMotion
  class RecordingRenderer extends sdk.CanvasGraphRenderer {
    render(snapshot, frame) {
      super.render(snapshot, frame)
      latestSnapshot = snapshot
      if (observedMotion) {
        const { zoom } = snapshot.viewport
        if (zoom > observedMotion.min && zoom < observedMotion.max)
          observedMotion.frames++
      }
    }
  }
  const renderer = new RecordingRenderer(options)
  const fitPreview = hiddenLive ? document.createElement('aside') : surface
  const fitRenderer = hiddenLive
    ? new sdk.CanvasGraphRenderer({
        ...options,
        labels: { ...options.labels, mode: 'all' }
      })
    : renderer
  const nodes = [
    { id: 'label', label: 'MMMM', position: { x: -28, y: 9 } },
    { id: 'other', position: { x: 28, y: -9 } }
  ]
  const padding = { top: 37, right: 61, bottom: 23, left: 19 }
  const engine = sdk.createGraphEngine({
    graph: { nodes, edges: [{ id: 'edge', source: 'label', target: 'other' }] },
    viewport: {
      width: 540,
      height: 360,
      center: { x: 0, y: 0 },
      zoom: Math.max(2.6, minZoom),
      minZoom,
      maxZoom: 8
    },
    viewportConstraints: {
      panExtent: { minX: -200, maxX: 200, minY: -180, maxY: 180 }
    },
    renderer,
    theme: {
      backgroundColor: '#ffffff',
      node: { fill: '#4a7ca0', stroke: '#224688', radius: 14 },
      edge: { stroke: '#387d7f', strokeWidth: 5, arrow: { end: false } },
      label: {
        fontFamily: 'Arial',
        fontSize: 20,
        fill: '#002215',
        backgroundFill: '#faebc8',
        backgroundStroke: '#703219',
        backgroundStrokeWidth: 2,
        backgroundInsets: { left: 28, right: 8, top: 16, bottom: 6 }
      }
    }
  })
  const canvas = () =>
    surface.querySelector('canvas[data-graphora-renderer="canvas-2d"]')
  const fitCanvas = () =>
    hiddenLive ? fitPreview.querySelector('canvas') : canvas()
  const labelTexts = nodes.flatMap((node) => (node.label ? [node.label] : []))

  function measureFit() {
    const before = engine.getViewport()
    const constraints = engine.getViewportConstraints()
    const measuredTexts = new Set()
    const proto = CanvasRenderingContext2D.prototype
    const original = proto.measureText
    let target
    try {
      proto.measureText = function (text) {
        if (labelTexts.includes(text)) measuredTexts.add(text)
        return original.call(this, text)
      }
      target = engine.getFitViewport({ extent: 'rendered', padding })
    } finally {
      proto.measureText = original
    }
    const afterRead = engine.getViewport()
    engine.setViewport(target)
    engine.render()
    const live = pixelBounds(canvas(), devicePixelRatio)
    if (hiddenLive) fitRenderer.render(latestSnapshot)
    const painted = hiddenLive
      ? pixelBounds(fitPreview.querySelector('canvas'), devicePixelRatio)
      : live
    const svg = new DOMParser().parseFromString(
      fitRenderer.exportSvg({ scope: 'viewport' }).svg,
      'image/svg+xml'
    )
    const text = [...svg.querySelectorAll('text')].find(
      (label) => label.textContent === 'MMMM'
    )
    const scale = Number(
      text?.getAttribute('transform')?.match(/scale\(([^)]+)\)/)?.[1] ?? 1
    )
    return {
      before,
      constraints,
      padding,
      afterRead,
      target,
      applied: engine.getViewport(),
      fitLabels: [...measuredTexts].sort(),
      liveLabelInk: live.labelInk,
      labelPixels: Number(text?.getAttribute('font-size')) * scale,
      painted,
      remaining: {
        top: painted.top - padding.top,
        right: target.width - padding.right - painted.right,
        bottom: target.height - padding.bottom - painted.bottom,
        left: painted.left - padding.left
      }
    }
  }

  try {
    engine.mount(surface)
    if (hiddenLive) {
      document.body.append(fitPreview)
      fitRenderer.mount(fitPreview)
      fitRenderer.resize({ width: 540, height: 360 })
    }
    engine.render()
    const configured = measureFit()
    const originalPaint = canvas().toDataURL()
    const originalFitPaint = fitCanvas().toDataURL()
    engine.setViewport(configured.before)
    engine.render()
    observedMotion = {
      min: Math.min(configured.before.zoom, configured.target.zoom),
      max: Math.max(configured.before.zoom, configured.target.zoom),
      frames: 0
    }
    const animation = engine.animateViewport(configured.target, {
      durationMs: 550,
      reducedMotion: false
    })
    const finished = await animation.finished
    await new Promise((resolve) =>
      globalThis.requestAnimationFrame(() =>
        globalThis.requestAnimationFrame(resolve)
      )
    )
    if (hiddenLive) fitRenderer.render(latestSnapshot)
    const native = {
      finished: finished.status,
      intermediateFrames: observedMotion.frames,
      viewport: engine.getViewport(),
      painted: pixelBounds(fitCanvas(), devicePixelRatio),
      sameLivePaint: canvas().toDataURL() === originalPaint,
      sameFitPaint: fitCanvas().toDataURL() === originalFitPaint
    }
    observedMotion = undefined
    // A resolver with no marks disables the affine shortcut for the reference fit.
    renderer.setVisuals({ node: () => undefined })
    engine.render()
    const samePaintAtConfiguredTarget = canvas().toDataURL() === originalPaint
    engine.setViewport(configured.before)
    return {
      configured,
      measured: measureFit(),
      native,
      samePaintAtConfiguredTarget
    }
  } finally {
    if (hiddenLive) {
      fitRenderer.destroy()
      fitPreview.remove()
    }
    engine.destroy()
  }

  function pixelBounds(bitmap, ratio) {
    const { width, height } = bitmap
    const { data } = bitmap.getContext('2d').getImageData(0, 0, width, height)
    let left = width,
      top = height,
      right = 0,
      bottom = 0
    let labelInk = false
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = 4 * (y * width + x)
        if (
          data[i] === 0 &&
          data[i + 1] === 34 &&
          data[i + 2] === 21 &&
          data[i + 3] === 255
        )
          labelInk = true
        if (
          data[i + 3] <= 120 ||
          Math.min(data[i], data[i + 1], data[i + 2]) > 224
        )
          continue
        left = Math.min(left, x)
        right = Math.max(right, x + 1)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y + 1)
      }
    if (right === 0) throw new Error('Expected painted pixels')
    return {
      left: left / ratio,
      top: top / ratio,
      right: right / ratio,
      bottom: bottom / ratio,
      labelInk
    }
  }
}
