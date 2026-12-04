import assert from 'node:assert/strict'
import { copyFile } from 'node:fs/promises'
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
        'recipe.ts'
      ],
      consumer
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
              const outlines = [2.5, 4, 4, 3]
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
            await page.close()
          }
        }
      }
      return { chromium: browser.version(), checks }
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
  const path = (tree, stroke) =>
    tree.querySelector('path[stroke="' + stroke + '"]')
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
        [{ hoveredNodeId: 'start' }, '#0284c7'],
        [{ highlightedNodeIds: ['start'] }, '#0f766e'],
        [{ focusedNodeId: 'start' }, '#ad680e'],
        [{ draggingNodeId: 'start' }, '#ea580c']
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
