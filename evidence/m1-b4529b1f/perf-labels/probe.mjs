import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer, createViewport, worldToScreen } from '@graphspotlight/renderer'

const canvasHost = document.querySelector('#graph')
const apply = document.querySelector('button')
const viewport = createViewport({ width: 1280, height: 800, center: { x: 0, y: 0 }, zoom: 1 })
const seed = 20260910
let randomState = seed
const jitter = () => {
  randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0
  return randomState / 2 ** 32 * 2 - 1
}
const graph = { nodes: [], edges: [] }
for (let i = 0; i < 1000; i++) {
  graph.nodes.push({
    id: i,
    position: { x: (i % 40 - 19.5) * 25 + jitter(), y: (Math.floor(i / 40) - 12) * 24 + jitter() },
    ...(i % 5 === 0 ? { label: 'node-' + i } : {})
  })
  for (const target of [i % 40 < 39 ? i + 1 : null, i < 960 ? i + 40 : null]) {
    if (target === null) continue
    const key = graph.edges.length
    graph.edges.push({ id: 'e' + key, source: i, target, directed: false,
      ...(key % 10 === 0 ? { label: 'edge-' + key } : {}) })
  }
}
const selected = 500
const allLabels = [...graph.nodes, ...graph.edges].flatMap(item => item.label ? [item.label] : []).sort()
const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
function check(value, message) { if (!value) throw Error(message) }
async function hash(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('')
}
let active
let lastInput
let firstAuditPixels
function destroy() {
  if (!active) return
  const state = active
  active = undefined
  state.engine.destroy()
  check(canvasHost.childElementCount === 0, 'destroy retained DOM children')
}
async function setup(mode, profile) {
  destroy()
  const renderer = new CanvasGraphRenderer({ labels: { mode: 'all', showEdgeLabels: true, pickable: false } })
  const engine = createGraphEngine({ graph, viewport, renderer,
    displayDetail: { mode, nodeCountThreshold: 500, edgeCountThreshold: 1000 } })
  const stamps = {}
  let scheduled = 0, before = 0, after = 0, latest, next
  const stage = (name, snapshot) => {
    stamps[name] = performance.now()
    if (name === 'overlay') latest = snapshot
  }
  if (profile) {
    for (const name of ['background', 'underlay', 'decoration', 'overlay']) {
      renderer.addLayer({ id: 'probe-' + name, type: 'canvas', order: name,
        draw(_context, layer) { stage(name, layer.snapshot) } })
    }
  }
  engine.onLifecycle('render:scheduled', () => scheduled++)
  engine.onLifecycle('render:before', () => { before++; stamps.before = performance.now() })
  engine.onLifecycle('render:after', event => {
    stamps.after = performance.now()
    after++
    if (next) { const done = next; next = null; done(event) }
  })
  active = { engine, renderer, mode, profile }
  engine.mount(canvasHost)
  engine.resize(viewport)
  engine.setInteractionState({ selectedNodeIds: [selected] })
  engine.render()
  await document.fonts.ready
  await frame()
  await frame()
  active.burst = async (round) => {
    const old = [scheduled, before, after]
    const settled = new Promise(resolve => { next = resolve })
    const start = performance.now()
    const sign = round % 2 === 0 ? 1 : -1
    // One task, four real public camera mutations, identical final camera in each arm.
    for (let i = 1; i <= 4; i++) engine.setViewport({ center: { x: sign * i, y: -sign * i }, zoom: 1 + sign * 0.01 })
    const issued = performance.now()
    const event = await settled
    const sampled = { ...stamps }
    await frame()
    check(scheduled - old[0] === 1 && before - old[1] === 1 && after - old[2] === 1, 'camera burst did not coalesce into one frame')
    check(event.mode === 'scheduled' && event.reasons.includes('viewport'), 'unexpected scheduled frame')
    const camera = engine.getViewport()
    check(camera.center.x === sign * 4 && camera.center.y === -sign * 4 && camera.zoom === 1 + sign * .01, 'camera mismatch')
    const target = worldToScreen(camera, graph.nodes[selected].position)
    check(engine.pick(target)?.nodeId === selected && engine.pick({ x: 2, y: 2 })?.type === 'canvas', 'hit/miss mismatch')
    const out = { inputMs: issued - start, queueAndSnapshotMs: sampled.before - issued,
      rendererMs: sampled.after - sampled.before, inputToRenderAfterMs: sampled.after - start,
      requested: 4, scheduled: 1, painted: 1, picked: selected, selected: engine.getInteractionState().selectedNodeIds.slice(), camera }
    if (profile) {
      check(latest.nodes.length === 1000 && latest.edges.length === graph.edges.length && latest.labels.length === allLabels.length, 'scene mismatch')
      out.sceneAndEdgesMs = sampled.underlay - sampled.background
      out.nodePaintMs = sampled.decoration - sampled.underlay
      out.labelResolveAndPaintMs = sampled.overlay - sampled.decoration
      out.decision = [latest.displayDetail.nodeLabels, latest.displayDetail.edgeLabels]
      const expected = mode === 'off' ? 'all' : mode === 'auto' ? 'important' : 'none'
      check(out.decision.every(d => d === expected), 'unexpected LOD decision')
    }
    check(out.selected.length === 1 && out.selected[0] === selected, 'selection mismatch')
    return out
  }
}
async function audit() {
  const { renderer, engine, mode } = active
  const canvas = canvasHost.querySelector('canvas')
  const ctx = canvas.getContext('2d')
  const called = []
  const original = ctx.fillText
  ctx.fillText = function (value, ...args) { called.push(value); return original.call(this, value, ...args) }
  try { engine.render() } finally { delete ctx.fillText }
  const expected = mode === 'off' ? allLabels : mode === 'auto' ? ['node-' + selected] : []
  check(JSON.stringify(called.sort()) === JSON.stringify(expected), 'painted labels differ from expected: ' + called.length)
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
  let changedPixels = 0
  if (mode === 'structure-only') firstAuditPixels = data.slice()
  else {
    check(firstAuditPixels?.length === data.length, 'missing matching structure-only image')
    for (let n = 0; n < data.length; n += 4) {
      if (data[n] !== firstAuditPixels[n] || data[n+1] !== firstAuditPixels[n+1] || data[n+2] !== firstAuditPixels[n+2] || data[n+3] !== firstAuditPixels[n+3]) changedPixels++
    }
    check(changedPixels > 0, 'labels did not change the canvas pixels')
  }
  return { fillTextCalls: called.length, labelIdsSha256: await hash(new TextEncoder().encode(JSON.stringify(called))), rgbaSha256: await hash(data),
    changedPixelsFromStructureOnly: changedPixels, hitPoint: worldToScreen(engine.getViewport(), graph.nodes[selected].position), canvas: [canvas.width, canvas.height] }
}
canvasHost.addEventListener('pointerdown', event => {
  const rect = canvasHost.getBoundingClientRect()
  const picked = active.engine.pick({ x: event.clientX - rect.left, y: event.clientY - rect.top })
  lastInput = { trusted: event.isTrusted, type: picked?.type, id: picked?.nodeId ?? null }
})
apply.addEventListener('click', event => {
  window.buttonTrusted = event.isTrusted
  window.buttonFrame = active.burst(0)
})
window.probe = { setup, burst: round => active.burst(round), audit, destroy,
  lastInput: () => lastInput, info: async () => ({ seed, nodes: graph.nodes.length, edges: graph.edges.length, labels: allLabels.length,
    fixtureSha256: await hash(new TextEncoder().encode(JSON.stringify(graph))), viewport, dpr: devicePixelRatio }) }
