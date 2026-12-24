import assert from 'node:assert/strict'
import { copyFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { build } from 'esbuild'
import { chromium } from '@playwright/test'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const evidence = await withPackedConsumer(
  root,
  async ({ consumer, run }) => {
    await copyFile(
      path.join(root, 'apps/storybook/src/recipes/native-world-strokes.ts'),
      path.join(consumer, 'recipe.ts')
    )
    await writeFile(
      path.join(consumer, 'entry.ts'),
      [
        "export * from './recipe.js'",
        "export { resolveLabelStyle } from '@graphspotlight/renderer'"
      ].join('\n')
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
      const measured = []
      for (const dpr of [1, 2]) {
        for (const backend of ['canvas', 'webgl']) {
          for (const world of [false, true]) {
            const page = await browser.newPage({ deviceScaleFactor: dpr })
            await page.setContent(
              '<main style="width:520px;height:240px"></main>'
            )
            await page.addScriptTag({ content: bundle.outputFiles[0].text })
            const result = await page.evaluate(runProbe, { backend, world })
            assert.equal(result.dpr, dpr)
            assert.equal(result.initialBackend, backend)
            const widths = [0.5, 1, 2].map((zoom) =>
              world ? Math.max(5, 7 * zoom) : 7
            )
            assert.deepEqual(result.edges, widths)
            assert.deepEqual(result.idleNodes, [3, 3, 3])
            assert.deepEqual(
              result.activeNodes,
              backend === 'canvas' && world ? [3, 5, 10] : [5, 5, 5]
            )
            assert.deepEqual(result.endpointSpan, [64, 128, 256])
            assert.equal(result.nodeBody, 'start')
            assert.equal(result.outlineOnly, 'canvas')
            assert.equal(result.insideWideStroke, world ? 'connection' : null)
            assert.deepEqual(result.backingSize, [520 * dpr, 240 * dpr])
            assert.ok(
              Math.abs(result.clippedStrokeRows / dpr - widths[2]) <= 1,
              JSON.stringify(result)
            )
            assert.deepEqual(
              result.exports,
              [0.5, 1, 2].flatMap((scale) =>
                ['graph', 'selection'].map((scope) => ({
                  scope,
                  scale,
                  svgEdge: world ? Math.max(5, 7 * scale) : 7,
                  pngEdge: world ? Math.max(5, 7 * scale) : 7,
                  svgNode:
                    backend === 'canvas' && world ? Math.max(3, 5 * scale) : 5,
                  pngNode:
                    backend === 'canvas' && world ? Math.max(3, 5 * scale) : 5
                }))
              )
            )
            assert.equal(result.liveZoomAfterExport, 2)
            assert.equal(result.zeroEdgeWidth, false)
            assert.equal(result.zeroEdgePick, null)
            if (backend === 'canvas') {
              const outlines = [2, 2, 3, 2]
              assert.deepEqual(
                result.interactionOutlines,
                outlines.map((width) => (world ? 2 * width : width))
              )
            }
            if (backend === 'webgl') {
              assert.equal(result.dashedBackend, 'canvas')
              assert.equal(result.dashedReason, 'edge-dash')
              assert.equal(result.fallbackWidth, widths[2])
              assert.equal(result.fallbackEdgePick, result.insideWideStroke)
              assert.equal(result.restoredBackend, 'webgl')
              assert.equal(result.contextLostBackend, 'canvas')
              assert.equal(result.contextLostReason, 'context-lost')
              assert.equal(result.contextLostWidth, widths[2])
            }
            checks.push({ backend, world, ...result })
            if (backend === 'canvas') {
              const results = await page.evaluate(checkMeasuredVisuals, world)
              for (const sample of results) {
                const { zoom } = sample
                const width = world ? Math.max(3, 5 * zoom) : 5
                assert.deepEqual(sample.native, [width])
                assert.equal(sample.custom, 5)
                assert.equal(sample.body, 'start')
                assert.equal(sample.replacedCenter, null)
                assert.equal(sample.replacement, 'end')
                for (const [native, custom, replaced] of [
                  sample.live,
                  sample.png
                ]) {
                  assert.ok(
                    Math.abs(native - width) <= 1 / dpr,
                    JSON.stringify(sample)
                  )
                  assert.ok(
                    Math.abs(custom - 5) <= 1 / dpr,
                    JSON.stringify(sample)
                  )
                  assert.equal(replaced, 0)
                }
              }
              measured.push({ dpr, world, samples: results })
            }
            await page.close()
          }
        }
      }
      const page = await browser.newPage()
      await page.addScriptTag({ content: bundle.outputFiles[0].text })
      const externalStyles = await page.evaluate(checkExternalLabelStyles)
      assert.deepEqual(externalStyles, {
        proxy: [13, 27],
        getter: [13, 27],
        circular: 21
      })
      return { chromium: browser.version(), checks, measured, externalStyles }
    } finally {
      await browser.close()
    }
  },
  {
    consumerDependencies: [
      '@graphspotlight/core',
      '@graphspotlight/engine',
      '@graphspotlight/renderer',
      '@graphspotlight/renderer-webgl',
      '@graphspotlight/layouts',
      '@dagrejs/dagre',
      'd3-force',
      'typescript'
    ]
  }
)
process.stdout.write(JSON.stringify(evidence, null, 2) + '\n')

async function runProbe({ backend, world }) {
  const {
    CanvasRenderingContext2D,
    DOMParser,
    document,
    devicePixelRatio,
    sdk
  } = globalThis
  const host = document.querySelector('main')
  const scene = sdk.mountNativeWorldStrokes(host, backend, world)
  const { engine, renderer } = scene
  const stroke = CanvasRenderingContext2D.prototype.stroke
  const paint = new Map()
  CanvasRenderingContext2D.prototype.stroke = function (...args) {
    paint.set(this.strokeStyle, this.lineWidth)
    return Reflect.apply(stroke, this, args)
  }
  const color = { edge: '#a21caf', active: '#0369a1', idle: '#334155' }
  const svg = (options = { scope: 'viewport' }) =>
    new DOMParser().parseFromString(
      renderer.exportSvg(options).svg,
      'image/svg+xml'
    )
  // Skip the glow, a wider path of the same color below an active item.
  const path = (tree, stroke) =>
    tree.querySelector('path[stroke="' + stroke + '"]:not([opacity="0.24"])')
  const width = (tree, stroke) =>
    Number(path(tree, stroke)?.getAttribute('stroke-width'))
  const edgeHit = (point) => {
    const hit = engine.pick(point)
    return hit?.type === 'edge' ? hit.edgeId : null
  }
  const bodyCanvas = () =>
    host.querySelector('canvas[data-graphora-renderer="canvas-2d"]')
  const gpuCanvas = () =>
    host.querySelector('canvas[data-graphora-renderer-layer="webgl"]')
  try {
    const initialBackend = scene.activeBackend()
    const edges = [],
      idleNodes = [],
      activeNodes = [],
      endpointSpan = []
    for (const zoom of [0.5, 1, 2]) {
      scene.setZoom(zoom)
      const frame = svg()
      edges.push(width(frame, color.edge))
      idleNodes.push(width(frame, color.idle))
      activeNodes.push(width(frame, color.active))
      const coordinates = path(frame, color.edge)
        .getAttribute('d')
        .match(/-?[0-9.]+/g)
        .map(Number)
      endpointSpan.push(coordinates[2] - coordinates[0])
    }
    const nodeBody = engine.pick({ x: 100, y: 120 })?.nodeId
    const outlineOnly = engine.pick({ x: 64, y: 120 })?.type
    const wide = { x: 260, y: 126.5 }
    const insideWideStroke = edgeHit(wide)
    const exports = []
    for (const scale of [0.5, 1, 2]) {
      for (const scope of ['graph', 'selection']) {
        const selected =
          scope === 'selection'
            ? { nodeIds: ['start'], edgeIds: ['connection'] }
            : {}
        const options = { scope, scale, ...selected }
        const frame = svg(options)
        paint.clear()
        renderer.exportImage({ ...options, pixelRatio: devicePixelRatio })
        exports.push({
          scope,
          scale,
          svgEdge: width(frame, color.edge),
          pngEdge: paint.get(color.edge),
          svgNode: width(frame, color.active),
          pngNode: paint.get(color.active)
        })
      }
    }
    const liveZoomAfterExport = engine.getViewport().zoom
    engine.setViewport({ center: { x: 85, y: 0 } })
    engine.render()
    const canvas = backend === 'webgl' ? gpuCanvas() : bodyCanvas()
    const backingSize = [canvas.width, canvas.height]
    const x = 0
    const strip = 40 * devicePixelRatio
    const y = 100 * devicePixelRatio
    const pixels = new Uint8Array(strip * 4)
    if (backend === 'webgl') {
      const gl = canvas.getContext('webgl2')
      gl.readPixels(x, y, 1, strip, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    } else {
      pixels.set(canvas.getContext('2d').getImageData(x, y, 1, strip).data)
    }
    let clippedStrokeRows = 0
    for (let i = 0; i < pixels.length; i += 4)
      if (pixels[i + 1] < 160 && pixels[i] > 75 && pixels[i + 2] > 75)
        clippedStrokeRows++

    const result = {
      dpr: devicePixelRatio,
      initialBackend,
      edges,
      idleNodes,
      activeNodes,
      endpointSpan,
      nodeBody,
      outlineOnly,
      insideWideStroke,
      exports,
      liveZoomAfterExport,
      backingSize,
      clippedStrokeRows
    }
    if (backend === 'webgl') {
      engine.setViewport({ center: { x: 0, y: 0 } })
      paint.clear()
      scene.setDashed(true)
      const dashed = renderer.getFrameReport()
      result.dashedBackend = dashed.backend
      result.dashedReason = dashed.fallbackReason
      result.fallbackWidth = paint.get(color.edge)
      result.fallbackEdgePick = edgeHit(wide)
      scene.setDashed(false)
      result.restoredBackend = scene.activeBackend()

      const gl = gpuCanvas().getContext('webgl2')
      const loseContext = gl.getExtension('WEBGL_lose_context')
      if (!loseContext) throw new Error('WEBGL_lose_context is unavailable')
      const lost = new Promise((resolve) =>
        gpuCanvas().addEventListener('webglcontextlost', resolve, {
          once: true
        })
      )
      loseContext.loseContext()
      await lost
      paint.clear()
      engine.render()
      const fallback = renderer.getFrameReport()
      result.contextLostBackend = fallback.backend
      result.contextLostReason = fallback.fallbackReason
      result.contextLostWidth = paint.get(color.edge)
    }
    if (backend === 'canvas') {
      engine.setViewport({ center: { x: 0, y: 0 } })
      result.interactionOutlines = [
        [{ hoveredNodeId: 'start' }, '#1d3fc4'],
        [{ highlightedNodeIds: ['start'] }, '#1d3fc4'],
        [{ focusedNodeId: 'start' }, '#9a3412'],
        [{ draggingNodeId: 'start' }, '#1d3fc4']
      ].map(([interaction, stroke]) => {
        engine.setInteractionState(interaction)
        engine.render()
        return width(svg(), stroke)
      })
    }
    engine.setInteractionState({})
    engine.setViewport({ center: { x: 0, y: 0 } })
    engine.store.updateEdgeAttributes(
      'connection',
      { 'graphora:style': { strokeWidth: 0 } },
      'replace'
    )
    engine.render()
    result.zeroEdgeWidth = path(svg(), color.edge) !== null
    result.zeroEdgePick = edgeHit({ x: 260, y: 120 })
    return result
  } finally {
    CanvasRenderingContext2D.prototype.stroke = stroke
    scene.destroy()
  }
}

async function checkMeasuredVisuals(world) {
  const { document, devicePixelRatio: dpr, DOMParser, Image, sdk } = globalThis
  const surface = document.querySelector('main')
  const scene = sdk.mountNativeWorldStrokes(surface, 'canvas', world)
  const { engine, renderer } = scene
  const box = { minX: -15, minY: -15, maxX: 15, maxY: 15 }
  const marker = '#be123c'
  const nativeColor = '#0369a1'
  const augment = {
    bounds: () => box,
    hitTest: () => false,
    draw(ctx) {
      ctx.fillStyle = '#16a34a'
      ctx.fillRect(-2, -2, 4, 4)
    },
    svg: () => [
      { type: 'rect', x: -2, y: -2, width: 4, height: 4, fill: '#16a34a' }
    ]
  }
  const replace = {
    measuredBody: 'replace',
    bounds: () => box,
    hitTest: ({ x, y }) =>
      Math.abs(Math.max(Math.abs(x), Math.abs(y)) - 10) <= 2,
    draw(ctx, { node, snapshot }) {
      ctx.strokeStyle = marker
      ctx.lineWidth = node.style.strokeWidth / snapshot.viewport.zoom
      ctx.strokeRect(-10, -10, 20, 20)
    },
    svg({ node, snapshot }) {
      return [
        {
          type: 'rect',
          x: -10,
          y: -10,
          width: 20,
          height: 20,
          fill: 'none',
          stroke: marker,
          strokeWidth: node.style.strokeWidth / snapshot.viewport.zoom
        }
      ]
    }
  }
  const hit = (x, y) => engine.pick({ x, y })?.nodeId ?? null
  const thickness = (canvas, x, y, color) => {
    const data = canvas
      .getContext('2d')
      .getImageData(x * dpr, (y - 7) * dpr, 1, 14 * dpr).data
    let matching = 0
    for (let i = 0; i < data.length; i += 4) {
      if (color.every((channel, index) => channel === data[i + index]))
        matching++
    }
    return matching / dpr
  }
  try {
    engine.updateNodeMeasurements(
      ['start', 'end'].map((id) => ({ id, width: 40, height: 32 }))
    )
    renderer.setVisuals({
      node: ({ id }) =>
        id === 'start' ? augment : id === 'end' ? replace : undefined
    })
    engine.setInteractionState({ selectedNodeIds: ['start', 'end'] })
    const samples = []
    for (const zoom of [0.5, 1, 2]) {
      scene.setZoom(zoom)
      const frame = new DOMParser().parseFromString(
        renderer.exportSvg({ scope: 'viewport' }).svg,
        'image/svg+xml'
      )
      const native = [
        ...frame.querySelectorAll(
          `path[stroke="${nativeColor}"]:not([opacity="0.24"])`
        )
      ].map((path) => Number(path.getAttribute('stroke-width')))
      const custom =
        Number(
          frame
            .querySelector(`rect[stroke="${marker}"]`)
            ?.getAttribute('stroke-width')
        ) * zoom
      const { width, height } = engine.getViewport()
      const [left, right] = [width / 2 - 80 * zoom, width / 2 + 80 * zoom]
      const center = height / 2
      const scan = (canvas) => [
        thickness(canvas, left, center - 16 * zoom, [3, 105, 161]),
        thickness(canvas, right, center - 10 * zoom, [190, 18, 60]),
        thickness(canvas, right, center - 16 * zoom, [3, 105, 161])
      ]
      const live = scan(
        surface.querySelector('canvas[data-graphora-renderer="canvas-2d"]')
      )
      const bitmap = renderer.exportImage({
        scope: 'viewport',
        pixelRatio: dpr
      })
      const image = new Image()
      image.src = bitmap.dataUrl
      await image.decode()
      const png = document.createElement('canvas')
      png.width = image.width
      png.height = image.height
      png.getContext('2d').drawImage(image, 0, 0)
      samples.push({
        zoom,
        native,
        custom,
        live,
        png: scan(png),
        body: hit(left, center),
        replacedCenter: hit(right, center),
        replacement: hit(right + 10 * zoom, center)
      })
    }
    return samples
  } finally {
    scene.destroy()
  }
}

function checkExternalLabelStyles() {
  const { resolveLabelStyle } = globalThis.sdk
  let fontSize = 13
  const proxy = new Proxy(Object.freeze({ fill: '#123456' }), {
    get(target, property, receiver) {
      if (property === 'fontSize') return fontSize
      return Reflect.get(target, property, receiver)
    }
  })
  class ExternalStyle {
    get fontSize() {
      return fontSize
    }
  }
  const getter = Object.freeze(new ExternalStyle())
  const metadata = {}
  metadata.self = metadata
  const circular = Object.freeze({ fontSize: 21, metadata })
  const size = (style) =>
    resolveLabelStyle({ ownerType: 'node', ownerId: 'n', style }).fontSize
  const initial = [size(proxy), size(getter)]
  fontSize = 27
  return {
    proxy: [initial[0], size(proxy)],
    getter: [initial[1], size(getter)],
    circular: size(circular)
  }
}
