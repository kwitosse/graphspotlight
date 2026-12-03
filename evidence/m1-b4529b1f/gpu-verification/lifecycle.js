import { createGraphEngine } from '@graphspotlight/engine'
import { createForceLayout } from '@graphspotlight/layouts'
import { createBrowserWorkerForceLayout } from '@graphspotlight/layouts/browser'
import { createWebGLForceLayout } from '@graphspotlight/layout-webgl'
import { createGraphRenderer } from '@graphspotlight/renderer-webgl'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { createPerformanceGraph } from './performance/medium-graph/src/fixture.ts'

const host = document.querySelector('#host')
const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
async function until(check) {
  const start = performance.now()
  while (!check()) {
    if (performance.now() - start > 8000) throw Error('Timeout waiting for renderer backend.')
    await frame()
  }
}
function observedDocument(mode, observe) {
  return {
    createElement(name) {
      const canvas = document.createElement(name)
      const create = canvas.getContext.bind(canvas)
      canvas.getContext = (kind, options) => {
        if (mode === 'unavailable') return null
        const gl = create(kind, options)
        if (!gl) return null
        observe(gl)
        if (mode === 'float-off') {
          const extension = gl.getExtension.bind(gl)
          gl.getExtension = key => key === 'EXT_color_buffer_float' ? null : extension(key)
        }
        if (mode === 'loss' || mode === 'abort') {
          const draw = gl.drawArrays.bind(gl)
          gl.drawArrays = (...args) => {
            draw(...args)
            gl.drawArrays = draw
            if (mode === 'loss') gl.getExtension('WEBGL_lose_context').loseContext()
            else observe(gl, 'abort')
          }
        }
        return gl
      }
      return canvas
    }
  }
}

const fixture = nodes => createPerformanceGraph({ nodeCount: nodes, edgeCount: Math.round(nodes * 1.8), seed: 20260910 })
const options = { iterations: 80, seed: 82, chargeStrength: -55, centerStrength: 0.05, collisionRadius: 6, linkDistance: 36 }

window.lifecycle = async () => {
  const graph = fixture(100)
  graph.nodes.forEach((n, index) => {
    const angle = index * 2 * Math.PI / graph.nodes.length
    n.position = {x: 120 * Math.cos(angle), y: 120 * Math.sin(angle)}
  })
  const renderer = createGraphRenderer({ renderer: 'webgl' })
  const engine = createGraphEngine({ graph, renderer })
  engine.mount(host)
  engine.render()
  const getGL = () => host.querySelector('[data-graphora-renderer-layer="webgl"]').getContext('webgl2')
  const gl = getGL()
  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  const info = gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER)
  const result = { renderer: { info, first: renderer.getFrameReport() }, layout: {} }
  const lose = gl.getExtension('WEBGL_lose_context')
  lose.loseContext()
  await until(() => renderer.getFrameReport()?.fallbackReason === 'context-lost')
  result.renderer.afterLoss = renderer.getFrameReport()
  // Allow the browser to finish dispatching the loss event before restore.
  await frame()
  lose.restoreContext()
  await until(() => renderer.getFrameReport()?.backend === 'webgl')
  result.renderer.restored = renderer.getFrameReport()
  engine.unmount()
  result.renderer.unmounted = { released: gl.isContextLost(), empty: !host.childElementCount }
  engine.mount(host)
  engine.render()
  const replacement = getGL()
  result.renderer.remounted = renderer.getFrameReport()
  const snapshot = engine.snapshot()
  engine.destroy()
  result.renderer.destroyed = { released: replacement.isContextLost(), empty: !host.childElementCount }
  for (const variant of ['default', 'disabled', 'dashed']) {
    const input = fixture(100)
    const backend = variant === 'default' ? createGraphRenderer() : createGraphRenderer({ renderer: 'webgl', disableWebGL: variant === 'disabled' })
    if (variant === 'dashed') input.edges[0].attributes = {'graphora:style': { strokeDash: [4,3] }}
    const view = createGraphEngine({ graph: input, renderer: backend })
    view.mount(host)
    view.render()
    result.renderer[variant] = backend instanceof CanvasGraphRenderer ? { backend: 'canvas' } : backend.getFrameReport()
    view.destroy()
  }
  const cpu = await createForceLayout(options).run(snapshot)
  const sameCPU = value => JSON.stringify(cpu.positions) === JSON.stringify(value.positions)
  for (const mode of ['success','unavailable','float-off','loss','abort','size']) {
    let gl
    const controller = new AbortController()
    const layout = createWebGLForceLayout({
      ...options, ...(mode === 'size' ? {maxNodes: 50} : {}),
      document: observedDocument(mode, (value, event) => {
        gl = value
        if (event === 'abort') controller.abort()
      })
    })
    try {
      const value = await layout.run(snapshot, {signal: controller.signal})
      result.layout[mode] = {
        report: layout.getLastReport(), sameCPU: sameCPU(value),
        count: value.positions.length, released: gl?.isContextLost()
      }
    } catch (e) {
      if (mode !== 'abort' || e.name !== 'AbortError') throw e
      result.layout.abort = { error: e.name, released: gl.isContextLost() }
    }
  }
  try {
    await createWebGLForceLayout({...options, fallback: 'error', document: observedDocument('unavailable', () => {})}).run(snapshot)
    throw Error('Expected strict fallback to reject')
  } catch (e) { result.layout.strictError = String(e.message) }
  return result
}

// Each invocation gets a fresh public-engine snapshot; only the solver call is timed.
window.timeLayout = async (backend, nodes) => {
  const engine = createGraphEngine({graph: fixture(nodes)})
  const input = engine.snapshot()
  const layout = backend === 'gpu' ? createWebGLForceLayout(options)
    : backend === 'cpuWorker' ? createBrowserWorkerForceLayout({...options, timeoutMs: 120000}) : createForceLayout(options)
  try {
    const start = performance.now()
    const value = await layout.run(input)
    const elapsedMs = performance.now() - start
    const report = layout.getLastReport?.()
    const points = value.positions.map(n => n.position)
    const byKey = new Map(value.positions.map(n => [n.key,n.position]))
    const lengths = input.edges.map(e => {
      const a = byKey.get(e.sourceKey), b = byKey.get(e.targetKey)
      return Math.hypot(a.x - b.x, a.y - b.y)
    })
    return {
      backend: report?.backend ?? backend, fallback: report?.fallbackReason, renderer: report?.renderer,
      elapsedMs, stages: report?.timings, count: points.length, finite: points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)),
      meanEdgeLength: lengths.reduce((a,b) => a+b, 0) / lengths.length,
      boundsDiagonal: Math.hypot(value.bounds.width, value.bounds.height),
      positionHash: Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(points))))).map(b => b.toString(16).padStart(2,'0')).join('')
    }
  } finally { layout.dispose?.(); engine.destroy() }
}
