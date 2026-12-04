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
  let fitWork
  const cappedFont = { minPixels: 8, maxPixels: 44 }
  const scenarios = [
    { name: 'css' },
    { name: 'upper cap', worldSize: cappedFont },
    {
      name: 'upper cap and world edges',
      worldSize: cappedFont,
      worldEdges: true
    },
    {
      name: 'hidden live label',
      worldSize: cappedFont,
      worldEdges: true,
      hiddenLive: true
    },
    {
      name: 'extend minZoom',
      worldSize: cappedFont,
      worldEdges: true,
      minZoom: 4.5
    },
    {
      name: 'above lower cap',
      worldSize: { minPixels: 40, maxPixels: 44 },
      worldEdges: true,
      nodeDistance: 80
    },
    { name: 'below lower cap', worldSize: cappedFont, nodeDistance: 620 },
    {
      name: 'two feasible pan regimes',
      worldSize: { minPixels: 40, maxPixels: 44 },
      worldEdges: true,
      nodeDistance: 110,
      panX: 200,
      fontSize: 21,
      witnessZoom: 1.50458
    }
  ]
  try {
    for (const dpr of [1, 2]) {
      const page = await browser.newPage({ deviceScaleFactor: dpr })
      try {
        await page.setContent('<main style="width:540px;height:360px"></main>')
        await page.addScriptTag({ content: outputFiles[0].text })
        for (const scenario of scenarios) {
          cases.push({
            dpr,
            ...scenario,
            ...(await page.evaluate(probe, scenario))
          })
        }
      } finally {
        await page.close()
      }
    }
    const workPage = await browser.newPage()
    try {
      await workPage.setContent(
        '<main style="width:540px;height:360px"></main>'
      )
      await workPage.addScriptTag({ content: outputFiles[0].text })
      fitWork = await workPage.evaluate(probeFitWork)
    } finally {
      await workPage.close()
    }
    process.stdout.write(
      JSON.stringify({ chromium: browser.version(), cases, fitWork }, null, 2) +
        '\n'
    )
    for (const sample of fitWork) {
      assert.deepEqual(sample.before, sample.after, sample.name)
      assert.ok(
        sample.measurements <= sample.budget,
        `${sample.name} measured ${sample.measurements} scenes (budget ${sample.budget})`
      )
      assert.ok(
        Math.abs(sample.fit.zoom - sample.reference.zoom) < 1e-6,
        sample.name
      )
    }
    const identical = fitWork.find(
      (sample) => sample.name === '192 identical world fonts'
    )
    const invisibleOutliers = fitWork.find(
      (sample) => sample.name === '192 world fonts with invisible outliers'
    )
    assert.ok(Math.abs(identical.fit.zoom - invisibleOutliers.fit.zoom) < 1e-8)
    for (const sample of cases) {
      const {
        configured,
        measured,
        native,
        samePaintAtConfiguredTarget,
        dpr,
        name,
        worldSize,
        hiddenLive = false,
        minZoom,
        fontSize = 20,
        witnessZoom,
        witness
      } = sample
      const context = `${name} at DPR ${dpr}`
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
        const resolvedSize = worldSize
          ? Math.max(
              worldSize.minPixels,
              Math.min(worldSize.maxPixels, fontSize * result.target.zoom)
            )
          : fontSize
        assert.ok(Math.abs(result.labelPixels - resolvedSize) < 1e-8, context)
        assert.ok(
          Object.values(result.remaining).every((value) => value >= -1 / dpr),
          context
        )
      }
      if (witnessZoom === undefined) {
        assert.ok(
          Math.abs(configured.target.zoom - measured.target.zoom) < 1e-6,
          `${context} selected ${configured.target.zoom}, measured fit gives ${measured.target.zoom}`
        )
        if (worldSize)
          assert.deepEqual(configured.painted, measured.painted, context)
      } else {
        assert.equal(witness.target.zoom, witnessZoom, context)
        assert.deepEqual(witness.fitLabels, ['MMMM'], context)
        assert.ok(witness.samePaintAtFullLimits, context)
        assert.ok(witness.painted.labelInk, context)
        assert.ok(
          Object.values(witness.remaining).every((value) => value >= 0),
          context
        )
        assert.ok(
          configured.target.zoom >= witnessZoom,
          `${context} selected ${configured.target.zoom}, but ${witnessZoom} paints ${JSON.stringify(witness.painted)} inside padding`
        )
        assert.ok(configured.target.zoom < 1.5046, context)
        assert.deepEqual(configured.painted, witness.painted, context)
      }
      if (name.startsWith('upper cap'))
        assert.ok(configured.target.zoom > worldSize.maxPixels / 20, context)
      if (name === 'above lower cap') {
        assert.ok(configured.target.zoom > worldSize.minPixels / 20, context)
        assert.ok(configured.target.zoom < worldSize.maxPixels / 20, context)
      }
      if (name === 'below lower cap')
        assert.ok(configured.target.zoom < worldSize.minPixels / 20, context)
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

function probeFitWork() {
  const { document, sdk } = globalThis
  const surface = document.querySelector('main')
  return [
    {
      name: '192 distinct world fonts',
      count: 192,
      columns: 16,
      distinct: true,
      world: true,
      budget: 63
    },
    {
      name: '1000 distinct world fonts',
      count: 1000,
      columns: 40,
      distinct: true,
      world: true,
      budget: 12
    },
    {
      name: '1000 tightly spaced font limits on 192 nodes',
      count: 192,
      labelCount: 1000,
      fontStep: 0.001,
      columns: 16,
      distinct: true,
      world: true,
      budget: 90
    },
    {
      name: '192 identical world fonts',
      count: 192,
      columns: 16,
      distinct: false,
      world: true,
      budget: 12
    },
    {
      name: '192 world fonts with invisible outliers',
      count: 192,
      columns: 16,
      distinct: false,
      world: true,
      outliers: true,
      budget: 12
    },
    {
      name: '192 distinct CSS fonts',
      count: 192,
      columns: 16,
      distinct: true,
      world: false,
      budget: 5
    }
  ].map(
    ({
      name,
      count,
      labelCount = count,
      fontStep = 0.015,
      columns,
      distinct,
      world,
      budget,
      outliers
    }) => {
      const renderer = new sdk.CanvasGraphRenderer({
        labels: {
          mode: 'all',
          ...(world ? { worldSize: { minPixels: 8, maxPixels: 44 } } : {})
        }
      })
      const nodes = Array.from({ length: count }, (_, index) => ({
        id: `node-${index}`,
        position: {
          x: (index % columns) * 48,
          y: Math.floor(index / columns) * 38
        }
      }))
      const invisible = outliers
        ? [
            {
              id: 'hidden',
              label: 'X',
              position: { x: -1e6, y: 1e6 }
            },
            {
              id: 'transparent',
              label: 'X',
              position: { x: 1e6, y: -1e6 }
            }
          ]
        : []
      const engine = sdk.createGraphEngine({
        graph: { nodes: [...invisible, ...nodes], edges: [] },
        ...(outliers
          ? {
              styleRules: {
                nodes: [
                  {
                    id: 'hide-outlier',
                    when: (node) => node.key === 'hidden',
                    appearance: { node: { visible: false } }
                  },
                  {
                    id: 'transparent-outlier',
                    when: (node) => node.key === 'transparent',
                    appearance: { node: { opacity: 0 } }
                  }
                ]
              }
            }
          : {}),
        additionalLabels: Array.from({ length: labelCount }, (_, index) => ({
          id: `label-${index}`,
          ownerType: 'node',
          ownerId: nodes[index % count].id,
          text: 'X',
          style: { fontSize: distinct ? 16 + fontStep * index : 16 }
        })),
        viewport: {
          width: 540,
          height: 360,
          center: { x: 0, y: 0 },
          zoom: 1,
          minZoom: 0.01,
          maxZoom: 8
        },
        renderer
      })
      try {
        engine.mount(surface)
        engine.render()
        const before = engine.getViewport()
        const measure = renderer.imageExportBoxes.bind(renderer)
        let measurements = 0
        renderer.imageExportBoxes = (...args) => {
          measurements++
          return measure(...args)
        }
        const options = {
          extent: 'rendered',
          padding: 30,
          belowMinZoom: 'clamp'
        }
        const fit = engine.getFitViewport(options)
        const after = engine.getViewport()
        // The neutral resolver selects the old measured path as a reference.
        renderer.imageExportBoxes = measure
        renderer.setVisuals({ node: () => undefined })
        const reference = engine.getFitViewport(options)
        return {
          name,
          measurements,
          budget,
          fit,
          reference,
          before,
          after
        }
      } finally {
        engine.destroy()
      }
    }
  )
}

async function probe({
  worldSize,
  worldEdges = false,
  hiddenLive = false,
  minZoom = 0.1,
  nodeDistance = 28,
  panX = Math.max(200, nodeDistance * 3),
  fontSize = 20,
  witnessZoom
}) {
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
      ...(worldSize ? { worldSize } : {})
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
    { id: 'label', label: 'MMMM', position: { x: -nodeDistance, y: 9 } },
    { id: 'other', position: { x: nodeDistance, y: -9 } }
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
      panExtent: { minX: -panX, maxX: panX, minY: -180, maxY: 180 }
    },
    renderer,
    theme: {
      backgroundColor: '#ffffff',
      node: { fill: '#4a7ca0', stroke: '#224688', radius: 14 },
      edge: { stroke: '#387d7f', strokeWidth: 5, arrow: { end: false } },
      label: {
        fontFamily: 'Arial',
        fontSize,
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
    let witness
    if (witnessZoom !== undefined) {
      engine.setViewport({ ...configured.before, maxZoom: witnessZoom })
      const limited = measureFit()
      const limitedPaint = canvas().toDataURL()
      engine.setViewport({
        ...limited.target,
        maxZoom: configured.before.maxZoom
      })
      engine.render()
      witness = {
        ...limited,
        samePaintAtFullLimits: limitedPaint === canvas().toDataURL()
      }
      engine.setViewport(configured.target)
    }
    // A resolver with no marks disables the affine shortcut for the reference fit.
    renderer.setVisuals({ node: () => undefined })
    engine.render()
    const samePaintAtConfiguredTarget = canvas().toDataURL() === originalPaint
    engine.setViewport(configured.before)
    return {
      configured,
      measured: measureFit(),
      native,
      witness,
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
          data[i] < 25 &&
          data[i + 1] >= 34 &&
          data[i + 1] < 58 &&
          data[i + 2] < 45 &&
          data[i + 3] > 200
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
