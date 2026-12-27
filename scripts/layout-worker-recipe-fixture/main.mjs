/* global window, performance, Worker, URL */
import { createGraphEngine } from '@graphspotlight/engine'
import { createViewport } from '@graphspotlight/renderer'
import {
  createHierarchicalLayout,
  createIncrementalLayout
} from '@graphspotlight/layouts'
import {
  createBrowserWorkerHierarchicalLayout,
  createBrowserWorkerIncrementalLayout,
  createBrowserWorkerLayout
} from '@graphspotlight/layouts/browser'

const workers = []
const NativeWorker = window.Worker
window.Worker = class extends NativeWorker {
  constructor(url, options) {
    super(url, options)
    const record = { name: options?.name ?? 'app', terminated: false }
    workers.push(record)
    const terminate = this.terminate.bind(this)
    this.terminate = () => {
      record.terminated = true
      terminate()
    }
  }
}
const liveWorkers = () => workers.filter((worker) => !worker.terminated).length

function laneGraph() {
  return {
    nodes: ['api', 'web', 'db', 'cache', 'queue'].map((id, index) => ({
      id,
      data: {
        lane: index < 2 ? 'edge' : 'store',
        // Function-holding business data must never be structured-cloned.
        render: () => id,
        owner: new Map([['team', 'platform']])
      }
    })),
    edges: [
      { id: 'api-db', source: 'api', target: 'db' },
      { id: 'web-cache', source: 'web', target: 'cache' }
    ]
  }
}

function insertionGraph(size) {
  const columns = Math.ceil(Math.sqrt(size))
  const nodes = Array.from({ length: size }, (_, id) => ({
    id,
    ...(id >= size - 3
      ? {}
      : {
          position: { x: 40 * (id % columns), y: 40 * Math.floor(id / columns) }
        }),
    data: { format: (value) => `${id}:${value}` }
  }))
  const edges = Array.from({ length: size * 2 }, (_, id) => ({
    id,
    source: id % size,
    target: (id * 37 + 11) % size
  }))
  return { nodes, edges }
}

function laneWorkerLayout(extra = {}) {
  return createBrowserWorkerLayout({
    name: 'app-lanes',
    nodeFields: (node) => ({ lane: node.data.lane }),
    options: { gap: 60, ...extra.options },
    ownership: extra.ownership,
    timeoutMs: extra.timeoutMs,
    createWorker: () =>
      new Worker(new URL('./lane-worker.mjs', import.meta.url), {
        type: 'module',
        name: 'app-lanes'
      })
  })
}

function engineFor(graph, layout) {
  return createGraphEngine({
    graph,
    layout,
    viewport: createViewport({
      width: 800,
      height: 500,
      x: 13,
      y: 17,
      zoom: 1.5
    })
  })
}

// Measures how long the main thread is unavailable while work runs.
function watchMainThread() {
  let last = performance.now()
  let maxGap = 0
  let stopped = false
  const tick = () => {
    const now = performance.now()
    maxGap = Math.max(maxGap, now - last)
    last = now
    if (!stopped) window.setTimeout(tick, 0)
  }
  window.setTimeout(tick, 0)
  return () => {
    stopped = true
    return Math.round(Math.max(maxGap, performance.now() - last))
  }
}

window.runCustomLane = async () => {
  const layout = laneWorkerLayout()
  const engine = engineFor(laneGraph(), layout)
  try {
    const before = engine.getViewport()
    const report = await engine.runLayout()
    return {
      applied: report?.appliedNodeCount,
      positions: Object.fromEntries(
        ['api', 'web', 'db', 'cache', 'queue'].map((id) => [
          id,
          engine.store.getNode(id).position
        ])
      ),
      viewportPreserved:
        JSON.stringify(before) === JSON.stringify(engine.getViewport()),
      workersCreated: workers.filter((w) => w.name === 'app-lanes').length,
      liveWorkers: liveWorkers()
    }
  } finally {
    engine.destroy()
    layout.dispose()
  }
}

window.runIncremental = async (size, iterations, mode) => {
  const layout =
    mode === 'worker'
      ? createBrowserWorkerIncrementalLayout({ iterations })
      : createIncrementalLayout({ iterations })
  const engine = engineFor(insertionGraph(size), layout)
  const created = workers.length
  try {
    const fixedBefore = engine.store.getNode(0).position
    const viewBefore = engine.getViewport()
    const stop = watchMainThread()
    const started = performance.now()
    const report = await engine.runLayout()
    const elapsed = Math.round(performance.now() - started)
    const maxMainThreadGapMs = stop()
    const added = [size - 3, size - 2, size - 1].map(
      (id) => engine.store.getNode(id).position
    )
    return {
      mode,
      applied: report?.appliedNodeCount,
      elapsed,
      maxMainThreadGapMs,
      fixedPreserved:
        JSON.stringify(fixedBefore) ===
        JSON.stringify(engine.store.getNode(0).position),
      viewportPreserved:
        JSON.stringify(viewBefore) === JSON.stringify(engine.getViewport()),
      addedFinite: added.every(
        (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y)
      ),
      workersCreated: workers.length - created,
      liveWorkers: liveWorkers()
    }
  } finally {
    engine.destroy()
    layout.dispose?.()
  }
}

function dependencyGraph(size) {
  const edges = []
  for (let id = 1; id < size; id++)
    for (const back of [1 + (id % 9), 1 + ((id * 37) % 60)])
      edges.push({ source: Math.max(0, id - back), target: id })
  return { nodes: Array.from({ length: size }, (_, id) => ({ id })), edges }
}

window.runHierarchical = async (size, mode) => {
  const layout =
    mode === 'worker'
      ? createBrowserWorkerHierarchicalLayout()
      : createHierarchicalLayout()
  const engine = engineFor(dependencyGraph(size), layout)
  const created = workers.length
  try {
    const stop = watchMainThread()
    const started = performance.now()
    const report = await engine.runLayout()
    const elapsed = Math.round(performance.now() - started)
    return {
      mode,
      size,
      applied: report?.appliedNodeCount,
      elapsed,
      maxMainThreadGapMs: stop(),
      positions: JSON.stringify(
        engine.store.getNodes().map((node) => node.position)
      ),
      workersCreated: workers.length - created,
      liveWorkers: liveWorkers()
    }
  } finally {
    engine.destroy()
    layout.dispose?.()
  }
}

window.runLifecycle = async (change) => {
  const layout = createBrowserWorkerIncrementalLayout({
    iterations: 4000,
    timeoutMs: change === 'timeout' ? 30 : 20000
  })
  const engine = engineFor(insertionGraph(1500), layout)
  const created = workers.length
  try {
    const job = engine.startLayout(layout)
    const terminal = job.finished.then(
      () => 'completed',
      (error) => error.message
    )
    await new Promise((resolve) => window.setTimeout(resolve, 60))
    if (change === 'cancel') job.cancel()
    if (change === 'source')
      engine.store.updateNodePosition(0, { x: -7, y: -8 })
    if (change === 'view')
      engine.setViewFilters([
        { id: 'hide', kind: 'node-filter', predicate: (node) => node.id !== 5 }
      ])
    if (change === 'supersession')
      await engine.startLayout({
        name: 'empty',
        run: () => ({ positions: [], bounds: null })
      }).finished
    if (change === 'destroy') engine.destroy()
    const result = await terminal
    // Give any late reply a chance to arrive; it must not be applied.
    await new Promise((resolve) => window.setTimeout(resolve, 50))
    return {
      change,
      terminal: result,
      canonicalPosition: engine.store.getNode(0).position,
      addedStillUnplaced: engine.store.getNode(1499).position === null,
      workersCreated: workers.length - created,
      liveWorkers: liveWorkers()
    }
  } finally {
    engine.destroy()
    layout.dispose()
  }
}

window.runSharedCancel = async () => {
  const layout = laneWorkerLayout({
    ownership: 'shared',
    options: { chunks: 40, chunkDelayMs: 5 }
  })
  const engine = engineFor(laneGraph(), layout)
  const created = workers.length
  try {
    const first = engine.startLayout(layout)
    const firstTerminal = first.finished.then(
      () => 'completed',
      (error) => error.message
    )
    await new Promise((resolve) => window.setTimeout(resolve, 30))
    first.cancel()
    const cancelled = await firstTerminal
    const positionAfterCancel = engine.store.getNode('db').position
    const second = await engine.runLayout()
    const liveBeforeDispose = liveWorkers()
    layout.dispose()
    return {
      cancelled,
      positionAfterCancel,
      secondApplied: second?.appliedNodeCount,
      workersCreated: workers.length - created,
      liveBeforeDispose,
      liveAfterDispose: liveWorkers()
    }
  } finally {
    engine.destroy()
    layout.dispose()
  }
}

window.ready = true
