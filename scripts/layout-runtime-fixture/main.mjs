/* global document, window, performance, TextEncoder */
import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'
import {
  createForceLayout,
  createIncrementalLayout
} from '@graphspotlight/layouts'
import { createBrowserWorkerForceLayout } from '@graphspotlight/layouts/browser'

const clock = () => performance.timeOrigin + performance.now()
const button = document.querySelector('#input')
const container = document.querySelector('#graph')
let active
let inputSamples = []

button.addEventListener('pointerdown', (event) => {
  if (event.isTrusted)
    inputSamples.push({
      start: performance.timeOrigin + event.timeStamp,
      handled: clock()
    })
})

function graph(initialMovable = false) {
  const nodes = Array.from({ length: 1000 }, (_, id) => ({
    id,
    label: `Service ${id}`,
    ...(initialMovable && id === 999
      ? {}
      : { position: { x: 24 * (id % 40), y: 24 * Math.floor(id / 40) } }),
    data: { note: `service-${id}-`.repeat(48) }
  }))
  const edges = Array.from({ length: 1800 }, (_, id) => ({
    id,
    source: id % nodes.length,
    target: (id * 47 + 13) % nodes.length
  }))
  return { nodes, edges }
}

function observeWorker(report) {
  const NativeWorker = window.Worker
  window.Worker = class extends NativeWorker {
    constructor(url, options) {
      const constructedAt = clock()
      super(url, options)
      const worker = { constructedAt, readyToPostAt: clock() }
      report.workers.push(worker)
      this.addEventListener('message', ({ data }) => {
        worker.receivedAt = clock()
        worker.phases = data.diagnostic
      })
      const postMessage = this.postMessage.bind(this)
      this.postMessage = (message) => {
        worker.postStart = clock()
        postMessage(
          report.lifecycle ? { ...message, diagnosticCancel: true } : message
        )
        worker.postEnd = clock()
        // The driver requests payload sizing separately from timed samples.
        if (report.sizePayload)
          worker.requestJsonBytes = new TextEncoder().encode(
            JSON.stringify(message)
          ).byteLength
      }
      const terminate = this.terminate.bind(this)
      this.terminate = () => {
        worker.terminatedAt = clock()
        terminate()
      }
    }
  }
  return () => {
    window.Worker = NativeWorker
  }
}

function observeTimers(report) {
  const nativeSet = window.setTimeout
  window.setTimeout = function (callback, delay, ...args) {
    if (report.layoutPending && delay === 0 && typeof callback === 'function') {
      const wait = { scheduledAt: clock() }
      report.zeroDelayTimers.push(wait)
      return nativeSet(
        function (...callbackArgs) {
          wait.resumedAt = clock()
          return callback.apply(this, callbackArgs)
        },
        delay,
        ...args
      )
    }
    return nativeSet(callback, delay, ...args)
  }
  return () => {
    window.setTimeout = nativeSet
  }
}

window.takeInputSamples = () => inputSamples.splice(0)

window.createLayoutCase = (mode, instrument, sizePayload, initialMovable) => {
  const engine = createGraphEngine({
    graph: graph(mode === 'incremental' && initialMovable),
    renderer: new CanvasGraphRenderer(),
    viewport: createViewport({ width: 800, height: 500, zoom: 0.75 })
  })
  const options = { iterations: 48, seed: 1 }
  const layout =
    mode === 'worker'
      ? createBrowserWorkerForceLayout(options)
      : mode === 'force'
        ? createForceLayout(options)
        : createIncrementalLayout(options)
  const renderStarts = []
  engine.onLifecycle('render:before', () => renderStarts.push(clock()))
  engine.onLifecycle('render:after', () => {
    const start = renderStarts.pop()
    if (active && start !== undefined) active.renders.push([start, clock()])
  })
  engine.mount(container)
  const originalApply = engine.applyLayoutResult
  engine.applyLayoutResult = function (...args) {
    if (!active) return originalApply.apply(this, args)
    const start = clock()
    try {
      return originalApply.apply(this, args)
    } finally {
      active.apply.push([start, clock()])
    }
  }
  let count = 1000

  window.runLayoutSample = async (scenario) => {
    if (scenario === 'small-change') {
      engine.store.applyBatch([
        { type: 'add-node', node: { id: count, label: 'New service' } },
        {
          type: 'add-edge',
          edge: { id: count + 1800, source: 1, target: count }
        }
      ])
      count++
    }
    const before = engine.snapshot()
    const viewport = engine.getViewport()
    const report = {
      mode,
      scenario,
      nodes: before.nodes.length,
      edges: before.edges.length,
      renders: [],
      apply: [],
      workers: [],
      zeroDelayTimers: [],
      incrementalTicks: instrument && mode === 'incremental' ? 0 : null,
      incrementalTickMs: instrument && mode === 'incremental' ? 0 : null,
      sizePayload
    }
    const restoreWorker = instrument ? observeWorker(report) : () => {}
    const restoreTimers =
      instrument && mode === 'incremental' ? observeTimers(report) : () => {}
    const measured = {
      name: layout.name,
      capabilities: layout.capabilities,
      async run(snapshot, context) {
        report.layoutStart = clock()
        report.layoutPending = true
        try {
          const result = await layout.run(snapshot, context)
          report.resultCount = result.positions.length
          return result
        } finally {
          report.layoutEnd = clock()
          report.layoutPending = false
        }
      }
    }
    active = report
    if (report.incrementalTicks !== null)
      window.__graphoraRecordLayoutTick = (ms) => {
        report.incrementalTicks++
        report.incrementalTickMs += ms
      }
    try {
      report.start = clock()
      const run = engine.startLayout(measured)
      await run.finished
      report.end = clock()
      const after = engine.snapshot()
      report.viewportPreserved =
        JSON.stringify(viewport) === JSON.stringify(engine.getViewport())
      report.protectedPreserved =
        mode !== 'incremental' ||
        before.nodes.every((node, index) => {
          if (!node.position) return true
          const position = after.nodes[index].position
          return (
            position?.x === node.position.x && position.y === node.position.y
          )
        })
      report.positions = after.nodes.map(({ id, position }) => [id, position])
      report.incrementalComputeMs =
        mode === 'incremental' ? report.layoutEnd - report.layoutStart : null
      return report
    } finally {
      active = undefined
      delete window.__graphoraRecordLayoutTick
      restoreTimers()
      restoreWorker()
    }
  }
  window.disposeLayoutCase = () => {
    engine.destroy()
    layout.dispose?.()
    if (container.querySelector('canvas'))
      throw new Error('Canvas survived destroy')
  }
}

// The disposable diagnostic worker announces message entry on a separate channel
// immediately before calling the real synchronous solver.
window.runWorkerCancellation = async (change) => {
  const engine = createGraphEngine({ graph: graph() })
  const layout = createBrowserWorkerForceLayout({
    iterations: 120,
    timeoutMs: change === 'timeout' ? 1 : 10000
  })
  const report = { lifecycle: true, workers: [] }
  const restoreWorker = observeWorker(report)
  const channel = new window.BroadcastChannel('graphora-layout-probe')
  let deadline
  try {
    const entered = new Promise((resolve) => {
      deadline = window.setTimeout(() => resolve(false), 5000)
      channel.onmessage = () => resolve(true)
    })
    const job = engine.startLayout(layout)
    const terminal = job.finished.then(
      () => 'completed',
      (error) => error.message
    )
    if (change !== 'timeout') {
      report.entered = await entered
      if (!report.entered) throw new Error('Worker did not enter its solver')
      if (change === 'source')
        engine.store.updateNodePosition(0, { x: -7, y: -8 })
      if (change === 'view')
        engine.setViewFilters([
          {
            id: 'hide',
            kind: 'node-filter',
            predicate: (node) => node.id !== 0
          }
        ])
      if (change === 'cancel') job.cancel()
      if (change === 'supersession')
        await engine.startLayout({
          name: 'empty',
          run: () => ({ positions: [], bounds: null })
        }).finished
      if (change === 'destroy') engine.destroy()
    }
    report.terminal = await terminal
    report.canonicalPosition = engine.store.getNode(0).position
    report.terminatedBeforeDispose =
      report.workers[0].terminatedAt !== undefined
    return report
  } finally {
    window.clearTimeout(deadline)
    channel.close()
    restoreWorker()
    engine.destroy()
    layout.dispose()
  }
}
