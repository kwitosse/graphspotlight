import { createNeighborLoader } from '@graphspotlight/core'
import {
  createGraphEngine,
  createGroupBackgroundLayer,
  createSemanticZoomController,
  installGraphExtension
} from '@graphspotlight/engine'
import {
  createIncrementalLayout,
  createObstacleRouter,
  type BrowserWorkerLike,
  type LayoutGeometrySnapshot
} from '@graphspotlight/layouts'
import { createBrowserWorkerForceLayout } from '@graphspotlight/layouts/browser'
import { createMinimapPlugin } from '@graphspotlight/layer-minimap'
import {
  attachGraphResultList,
  createGraphExploration,
  attachGraphCompanion
} from '@graphspotlight/interactions'
import {
  investigateGraph,
  projectGraphInvestigation
} from '@graphspotlight/analytics'
import {
  CanvasGraphRenderer,
  createEdgeBundlingRenderer,
  createCanvasImageCache,
  createCanvasImageVisual,
  createHtmlNodeLayer,
  createViewport,
  fitBounds,
  worldToScreen,
  type GraphRenderer,
  type GraphLayer,
  type CanvasImageAsset
} from '@graphspotlight/renderer'
import {
  createCombinedQualityFixture,
  type CombinedQualityOptions
} from './fixture.js'
import {
  createQualityLedger,
  createQualityFrameClock,
  type QualityLedger
} from './resources.js'
import type {
  PerformanceNodeData,
  PerformanceEdgeData
} from '../../medium-graph/src/fixture.js'

type N = PerformanceNodeData
type E = PerformanceEdgeData
type Phase =
  | 'setup'
  | 'steady'
  | 'pan'
  | 'zoom'
  | 'highlight'
  | 'loading'
  | 'animation'
  | 'export'
  | 'dispose'
interface FrameEvidence {
  phase: Phase
  rendererMs: number
  primaryPipelineMs: number
  auxiliaryLayerMs: number
  bundlingMs: number
  measureTextCalls: number
  textPaintCalls: number
  imagePaintCalls: number
  visibleNodes: number
  visibleEdges: number
  resolvedLabels: number
  htmlCards: number
}
interface Commands {
  measureTextCalls: number
  textPaintCalls: number
  imagePaintCalls: number
}
const commands = (): Commands => ({
  measureTextCalls: 0,
  textPaintCalls: 0,
  imagePaintCalls: 0
})
const pageUrl = new URL('./neighbor-page.json', import.meta.url).href

/** Native observer wrapper keeps only counters in the ledger; the owner owns the observer. */
function observed(callback: ResizeObserverCallback, ledger: QualityLedger) {
  const native = new ResizeObserver(callback)
  let release: (() => void) | undefined
  return {
    observe(element: Element) {
      release ??= ledger.acquire('observers')
      native.observe(element)
    },
    disconnect() {
      try {
        native.disconnect()
      } finally {
        release?.()
        release = undefined
      }
    }
  }
}

export async function runCombinedQuality(
  options: CombinedQualityOptions = {},
  settings: {
    readonly interactions?: boolean
    readonly exerciseWorker?: boolean
    readonly fullCompanion?: boolean
  } = {}
) {
  const fixture = createCombinedQualityFixture(options)
  const ledger = createQualityLedger(),
    clock = createQualityFrameClock(ledger),
    releaseSession = ledger.acquire('sessions')
  const host = document.createElement('div')
  host.dataset.qualityHost = 'true'
  host.style.cssText =
    'position:fixed;left:0;top:0;width:1200px;max-width:100vw;height:650px;background:white;z-index:99999'
  document.body.append(host)
  const auxiliary = document.createElement('div')
  auxiliary.style.cssText =
    'position:fixed;left:-10000px;width:320px;max-height:500px;overflow:auto'
  document.body.append(auxiliary)
  let phase: Phase = 'setup',
    disposed = false,
    layerMs = 0,
    rendererTotal = 0
  let currentCommands = commands()
  const frames: FrameEvidence[] = [],
    timings: Record<string, number> = {},
    assetHandles: CanvasImageAsset[] = [],
    cleanup: Array<() => void> = []
  let frameOverflow = 0,
    pendingTransport = 0
  const transportWaiters = new Set<() => void>()
  let peakResources = ledger.snapshot()
  const notePeak = () => {
    const current = ledger.peak()
    peakResources = Object.freeze(
      Object.fromEntries(
        Object.keys(current).map((key) => [
          key,
          Math.max(
            current[key as keyof typeof current],
            peakResources[key as keyof typeof peakResources]
          )
        ])
      ) as typeof peakResources
    )
  }
  const now = () => performance.now()
  const assetCache = createCanvasImageCache({
    maxEntries: 8,
    maxImagePixels: 4096,
    maxTotalPixels: 32768
  })
  const canvas = new CanvasGraphRenderer<N, E>({ labels: { mode: 'all' } })
  const originalRender = canvas.render.bind(canvas)
  canvas.render = (snapshot) => {
    const started = now(),
      layersBefore = layerMs
    currentCommands = commands()
    originalRender(snapshot)
    const elapsed = now() - started,
      auxiliaryLayerMs = layerMs - layersBefore
    rendererTotal += elapsed
    const frame: FrameEvidence = {
      phase,
      rendererMs: elapsed,
      primaryPipelineMs: Math.max(0, elapsed - auxiliaryLayerMs),
      auxiliaryLayerMs,
      bundlingMs: 0,
      ...currentCommands,
      visibleNodes: snapshot.nodes.length,
      visibleEdges: snapshot.edges.length,
      resolvedLabels: snapshot.labels.length,
      htmlCards: host.querySelectorAll('[data-quality-card]').length
    }
    if (frames.length < 512) frames.push(frame)
    else frameOverflow++
    notePeak()
  }
  const bundled = createEdgeBundlingRenderer(canvas, {
    enabled: true,
    maxNodes: 6000,
    maxEdges: 20000,
    maxSourceReferences: 15000,
    maxBuckets: 2000,
    minLength: 40
  })
  const renderer: GraphRenderer<N, E> = {
    mount: (element) => bundled.mount(element),
    unmount: () => bundled.unmount(),
    destroy: () => bundled.destroy?.(),
    resize: (size) => bundled.resize(size),
    setInvalidationHandler: (handler) =>
      bundled.setInvalidationHandler?.(handler),
    render(snapshot) {
      const started = now(),
        before = rendererTotal
      bundled.render(snapshot)
      const last = frames.at(-1)
      if (last)
        last.bundlingMs += Math.max(
          0,
          now() - started - (rendererTotal - before)
        )
    },
    pick: (point, snapshot) => bundled.pick(point, snapshot),
    pickLabel: (point, snapshot) =>
      bundled.pickLabel?.(point, snapshot) ?? null,
    exportImage: (options) => bundled.exportImage!(options),
    exportSvg: (options) => bundled.exportSvg!(options)
  }
  const renderHandles = new Map<number, unknown>()
  let renderSequence = 0
  const renderScheduler = {
    schedule(callback: () => void) {
      const id = ++renderSequence
      const handle = clock.requestFrame(() => {
        renderHandles.delete(id)
        callback()
      })
      renderHandles.set(id, handle)
      return id
    },
    cancel(handle: unknown) {
      const token = renderHandles.get(handle as number)
      renderHandles.delete(handle as number)
      if (token !== undefined) clock.cancelFrame(token)
    }
  }
  const started = now()
  const engine = createGraphEngine<N, E>({
    graph: fixture.graph,
    renderer,
    viewport: createViewport({
      width: Math.min(1200, window.innerWidth),
      height: 650
    }),
    displayDetail: { mode: fixture.config.detail },
    theme: {
      node: { radius: 14 },
      label: { fontSize: 10, maxWidth: 90, maxLines: 2, lineHeight: 12 }
    },
    renderScheduler,
    resizeObserverFactory: (callback) =>
      observed((entries) => {
        if (entries[0]) callback(entries[0].contentRect)
      }, ledger)
  })
  timings.engineConstructionMs = now() - started
  let applyingSince: number | null = null
  const apply = engine.applyLayoutResult.bind(engine)
  engine.applyLayoutResult = (result, options) => {
    const start = now(),
      key =
        phase === 'animation'
          ? 'positionApplicationMs'
          : 'artifactApplicationMs'
    applyingSince = start
    try {
      return apply(result, options)
    } finally {
      applyingSince = null
      timings[key] = (timings[key] ?? 0) + now() - start
    }
  }
  cleanup.push(
    engine.on('node:positions-updated', () => {
      if (applyingSince !== null)
        timings.positionStoreBoundaryMs = now() - applyingSince
    })
  )
  const router = createObstacleRouter<N, E>({
    clearance: 1,
    laneSpacing: 3,
    maxGridPoints: 30000,
    maxVisited: 20000,
    maxSegmentChecks: 200000
  })
  const incremental = createIncrementalLayout<N, E>()
  const measurementOwner = {}
  const firstCards = fixture.graph.nodes.slice(0, 20)
  engine.updateNodeMeasurements(
    firstCards.map((node) => ({ id: node.id, width: 64, height: 40 })),
    { owner: measurementOwner }
  )
  engine.setAdditionalLabels(
    firstCards.map((node, index) => ({
      id: `quality-note-${index}`,
      ownerType: 'node',
      ownerId: node.id,
      text: `Owner note ${index}\nFull diagnostic text`,
      screenOffset: { x: 0, y: -32 },
      style: {
        fontSize: 9,
        maxWidth: 80,
        maxLines: 2,
        backgroundFill: '#ffffff'
      }
    }))
  )
  engine.setInteractionState({
    ...engine.getInteractionState(),
    focusedNodeId: fixture.graph.nodes[0].id
  })
  engine.mount(host)
  const context = host.querySelector('canvas')!.getContext('2d')!
  for (const method of [
    'measureText',
    'fillText',
    'strokeText',
    'drawImage'
  ] as const) {
    const original = context[method]
    // Instrument this owned public Canvas context only, never a browser prototype.
    Object.assign(context, {
      [method]: function (this: CanvasRenderingContext2D, ...args: unknown[]) {
        if (method === 'measureText') currentCommands.measureTextCalls++
        else if (method === 'drawImage') currentCommands.imagePaintCalls++
        else currentCommands.textPaintCalls++
        return Reflect.apply(original, this, args)
      }
    })
    cleanup.push(() => Object.assign(context, { [method]: original }))
  }
  const register = {
    addLayer(layer: GraphLayer<N, E>) {
      const timed = <T>(call: () => T): T => {
        const start = now()
        try {
          return call()
        } finally {
          layerMs += now() - start
        }
      }
      if (layer.type === 'html')
        return canvas.addLayer({
          ...layer,
          mount(root, scope) {
            return timed(() => layer.mount(root, scope))
          },
          update(root, scope) {
            return timed(() => layer.update?.(root, scope))
          }
        })
      return canvas.addLayer({
        ...layer,
        draw(context, scope) {
          return timed(() => layer.draw(context, scope))
        }
      })
    }
  }
  const html = register.addLayer(
    createHtmlNodeLayer({
      id: 'quality-html',
      measurements: engine,
      maxMounted: 20,
      minZoom: 0,
      maxCardSize: { width: 64, height: 40 },
      estimatedSize: { width: 64, height: 40 },
      shouldRender: (node) => (node.data?.index ?? Infinity) < 20,
      resizeObserver: (callback) => observed(() => callback(), ledger),
      mountCard(element, scope) {
        const card = document.createElement('div')
        card.dataset.qualityCard = 'true'
        card.style.cssText =
          'width:64px;height:40px;box-sizing:border-box;border:1px solid #2563eb;background:#fff;overflow:hidden;font:10px/14px sans-serif'
        card.textContent = `${scope.node.label ?? scope.node.id}`
        element.append(card)
        return {
          update(next) {
            if (card.textContent !== next.node.label)
              card.textContent = next.node.label ?? String(next.node.id)
          }
        }
      }
    })
  )
  cleanup.push(() => html.dispose())
  const groupLayer = register.addLayer(
    createGroupBackgroundLayer({
      id: 'quality-groups',
      snapshot: () => engine.viewSnapshot(),
      padding: 8
    })
  )
  cleanup.push(() => groupLayer.dispose())
  const minimap = installGraphExtension(
    engine,
    createMinimapPlugin({
      renderer: register,
      id: 'quality-minimap',
      width: 160,
      height: 100
    })
  )
  cleanup.push(() => minimap.dispose())
  const semantic = createSemanticZoomController(engine, {
    groups: fixture.groups,
    overviewBelow: 0.2,
    detailAbove: 0.3,
    overviewCollapsedGroupIds: fixture.groups
      .filter((group) => group.parentId !== undefined)
      .map((group) => group.id)
  })
  const list = attachGraphResultList(auxiliary, {
      label: 'Quality ranked source results'
    }),
    releasePresenter = ledger.acquire('presenters')
  cleanup.push(() => {
    list.dispose()
    releasePresenter()
  })
  if (settings.fullCompanion) {
    const exploration = createGraphExploration(engine),
      detach = attachGraphCompanion(auxiliary, exploration),
      release = ledger.acquire('presenters')
    cleanup.push(() => {
      detach()
      exploration.destroy()
      release()
    })
  }
  const assetsStarted = now()
  const assetPromises: Promise<void>[] = []
  for (let index = 0; index < 8; index++) {
    const fill = ['#2563eb', '#0f766e', '#c2410c', '#7c3aed'][index % 4]
    const url = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="${fill}"/><text x="10" y="22" fill="white">${index}</text></svg>`)}`
    const asset = assetCache.acquire(url),
      release = ledger.acquire('assets')
    assetHandles.push(asset)
    cleanup.push(() => {
      asset.dispose()
      release()
    })
    assetPromises.push(
      new Promise((resolve, reject) => {
        const update = () => {
          if (disposed) return
          const state = asset.getState()
          if (state.status === 'ready') resolve()
          else if (state.status === 'error') reject(state.error)
          if (!disposed) canvas.invalidateVisuals()
        }
        const unsubscribe = asset.subscribe(update)
        cleanup.push(unsubscribe)
        update()
      })
    )
  }
  const visuals = assetHandles.map((asset) =>
    createCanvasImageVisual<N, E>(asset, { width: 24, height: 24 })
  )
  canvas.setVisuals({
    node: (node) =>
      node.data && node.data.index % 7 === 0
        ? visuals[node.data.index % visuals.length]
        : null
  })
  const transportIdle = () =>
    pendingTransport === 0
      ? Promise.resolve()
      : new Promise<void>((resolve) => transportWaiters.add(resolve))
  const loader = createNeighborLoader<N, E>({
    store: engine.store,
    maxConcurrent: 1,
    maxStates: 4,
    maxResponseNodes: 25,
    maxResponseEdges: 25,
    async transport(request) {
      const release = ledger.acquire('requests')
      pendingTransport++
      notePeak()
      try {
        const response = await fetch(pageUrl, {
          signal: request.signal,
          cache: 'no-store'
        })
        if (!response.ok)
          throw new Error(`Quality neighbor HTTP ${response.status}`)
        const page = (await response.json()) as {
          nodes: { id: string; index: number }[]
        }
        if (request.signal.aborted || disposed)
          throw new DOMException('Cancelled', 'AbortError')
        const anchor = engine.store.getNode(request.nodeId)!.position!
        return {
          nodes: page.nodes.map((node, index) => ({
            id: node.id,
            label: `Loaded service ${index}`,
            position: {
              x: anchor.x + ((index % 5) + 1) * 44,
              y: anchor.y + (Math.floor(index / 5) + 1) * 44
            },
            data: {
              index: fixture.config.nodeCount + node.index,
              cluster: node.index % 6,
              isHub: false
            }
          })),
          edges: page.nodes.map((node, index) => ({
            id: `quality-page-edge-${index}`,
            source: request.nodeId,
            target: node.id,
            directed: true,
            data: { kind: 'bridge' as const }
          }))
        }
      } finally {
        release()
        pendingTransport--
        if (pendingTransport === 0) {
          for (const resolve of transportWaiters) resolve()
          transportWaiters.clear()
        }
      }
    },
    async place(request) {
      if (!request.isCurrent() || request.signal.aborted) return
      const snapshot = engine.viewSnapshot(),
        added = new Set(request.addedNodeIds.map(String))
      incremental.setOptions({
        movableNodeKeys: [...added],
        fixedNodeKeys: snapshot.nodes
          .filter((node) => !added.has(node.key))
          .map((node) => node.key),
        iterations: 48,
        collisionRadius: 16,
        linkDistance: 44
      })
      const geometry = engine.createLayoutGeometry()
      engine.setLayoutGeometry(geometry)
      const start = now(),
        result = await incremental.run(snapshot, { geometry })
      timings.incrementalComputeMs = now() - start
      if (!request.isCurrent() || request.signal.aborted || disposed) return
      phase = 'animation'
      const animationStart = now(),
        animation = engine.animateLayoutResult(result, {
          durationMs: 100,
          scheduler: clock
        })
      const stop = () => animation.cancel()
      request.signal.addEventListener('abort', stop, { once: true })
      try {
        await animation.finished
      } finally {
        request.signal.removeEventListener('abort', stop)
        timings.animationElapsedMs = now() - animationStart
      }
    }
  })
  const frame = () =>
    new Promise<void>((resolve) => clock.requestFrame(() => resolve()))
  const boundary = async (name: string, action: () => void) => {
    engine.render()
    const start = now()
    let before = 0
    const unlisten = engine.onLifecycle('render:before', () => {
      if (!before) before = now() - start
    })
    try {
      action()
      await frame()
      await frame()
    } finally {
      unlisten()
    }
    timings[`${name}ScheduleAndSnapshotMs`] = before
    timings[`${name}BoundaryMs`] = now() - start
  }
  const dispose = () => {
    if (disposed) return
    disposed = true
    phase = 'dispose'
    const errors: unknown[] = []
    for (const stop of [
      () => loader.dispose(),
      () => semantic.dispose(),
      () => incremental.dispose(),
      () => router.dispose(),
      ...cleanup.reverse(),
      () => engine.destroy(),
      () => assetCache.dispose(),
      () => clock.dispose()
    ])
      try {
        stop()
      } catch (error) {
        errors.push(error)
      }
    cleanup.length = 0
    assetHandles.length = 0
    visuals.length = 0
    host.remove()
    auxiliary.remove()
    releaseSession()
    if (errors.length)
      throw new AggregateError(errors, 'Combined quality cleanup failed.')
  }
  try {
    await Promise.all(assetPromises)
    timings.assetReadinessMs = now() - assetsStarted
    // Run the real public obstacle router on a declared bounded subgraph only.
    const source = engine.viewSnapshot(),
      routeEdges = source.edges.slice(0, 24),
      keys = new Set(
        routeEdges.flatMap((edge) => [edge.sourceKey, edge.targetKey])
      ),
      routeNodes = source.nodes.filter((node) => keys.has(node.key))
    const geometry = engine.createLayoutGeometry({ padding: 2 })
    engine.setLayoutGeometry(geometry)
    const subsetGeometry: LayoutGeometrySnapshot = {
      ...geometry,
      nodes: geometry.nodes.filter((node) => keys.has(node.key)),
      labels: geometry.labels?.filter((label) => keys.has(label.ownerKey))
    }
    const routeStarted = now(),
      routed = await router.run(
        { ...source, nodes: routeNodes, edges: routeEdges },
        { geometry: subsetGeometry }
      )
    timings.routingMs = now() - routeStarted
    engine.applyLayoutResult({
      ...routed,
      positions: [],
      bounds: source.bounds,
      provenance: geometry.provenance
    })
    const diagnostics = router.getDiagnostics()!
    const bounds = engine.snapshot().bounds
    engine.setViewport(fitBounds(engine.getViewport(), bounds, { padding: 40 }))
    if (fixture.config.overview) {
      engine.setViewport({ zoom: 0.15 })
      semantic.refresh()
    } else {
      engine.setViewport({ zoom: Math.max(0.32, engine.getViewport().zoom) })
      semantic.refresh()
    }
    await frame()
    await frame()
    phase = 'steady'
    const readyStart = now()
    engine.render()
    timings.readyMs = now() - started
    timings.steadyEngineRenderMs = now() - readyStart
    const steady = frames.at(-1)!,
      baseFacts = {
        ...steady,
        sourceNodes: engine.snapshot().nodes.length,
        sourceEdges: engine.snapshot().edges.length,
        assetsReady: assetHandles.filter(
          (asset) => asset.getState().status === 'ready'
        ).length,
        retainedImagePixels: assetCache.retainedPixels
      }
    const routeFacts = {
      requestedEdges: routeEdges.length,
      obstacleNodes: routeNodes.length,
      producedRoutes:
        routed.edgeRoutes?.mode === 'replace'
          ? routed.edgeRoutes.items.length
          : 0,
      displayedRoutes: engine.getLayoutArtifacts().edgeRoutes?.length ?? 0,
      statuses: diagnostics.edges.map((edge) => edge.status),
      segmentChecks: diagnostics.segmentChecks,
      visited: diagnostics.visited
    }
    let exports: Record<string, unknown> = {}
    if (settings.interactions !== false) {
      const viewport = engine.getViewport()
      phase = 'pan'
      await boundary('pan', () =>
        engine.setViewport({
          center: { x: viewport.center.x + 8, y: viewport.center.y + 4 }
        })
      )
      phase = 'zoom'
      await boundary('zoom', () =>
        engine.setViewport({ zoom: viewport.zoom * 1.02 })
      )
      const target = engine.viewSnapshot().nodes.at(-1)!,
        point = worldToScreen(engine.getViewport(), target.position!)
      const pickStart = now()
      for (let i = 0; i < 5; i++) {
        const picked = engine.pick(point)
        if (picked?.type !== 'node' || picked.nodeId !== target.id)
          throw new Error('Combined node pick did not match the visible owner.')
      }
      timings.fiveNodePicksMs = now() - pickStart
      const missStart = now()
      for (let i = 0; i < 5; i++)
        if (engine.pick({ x: -1_000_000, y: -1_000_000 })?.type !== 'canvas')
          throw new Error('Combined miss pick was not canvas.')
      timings.fiveMissPicksMs = now() - missStart
      phase = 'highlight'
      await boundary('highlight', () =>
        engine.setInteractionState({
          ...engine.getInteractionState(),
          selectedNodeIds: [target.id]
        })
      )
      const result = investigateGraph(
          engine.snapshot(),
          engine.viewSnapshot(),
          {
            kind: 'ranking',
            scope: 'source',
            topK: 5,
            options: { maxIterations: 8, maxEdgeVisits: 100000 }
          }
        ),
        projection = projectGraphInvestigation(
          result,
          engine.snapshot(),
          engine.viewSnapshot()
        )
      const domStart = now()
      list.update(projection)
      timings.resultDomUpdateMs = now() - domStart
      semantic.suspend()
      engine.setViewGroups({ groups: fixture.groups, collapsedGroupIds: [] })
      const beforeLoad = engine.snapshot(),
        fixed = beforeLoad.nodes.map((node) => ({
          id: node.id,
          position: node.position
        })),
        anchor = beforeLoad.nodes.at(-1)!.id
      phase = 'loading'
      const loadStart = now(),
        loaded = await loader.load(anchor)
      timings.neighborLoadWithPlacementMs = now() - loadStart
      if (
        loaded.status !== 'success' ||
        loaded.result?.addedNodeIds.length !== 25
      )
        throw new Error(`Combined neighbor load failed: ${loaded.status}`)
      for (const node of fixed) {
        const after = engine.store.getNode(node.id)?.position
        if (after?.x !== node.position?.x || after?.y !== node.position?.y)
          throw new Error(
            'Incremental quality placement moved a fixed existing node.'
          )
      }
      phase = 'export'
      engine.render()
      const camera = engine.getViewport(),
        imageStart = now(),
        png = renderer.exportImage!({
          scope: 'viewport',
          pixelRatio: 1,
          maxDimension: 2048,
          maxPixels: 2_000_000
        })
      timings.pngExportMs = now() - imageStart
      const svgStart = now(),
        svg = renderer.exportSvg!({
          scope: 'viewport',
          unsupportedVisuals: 'raster',
          maxRasterPixels: 1_000_000,
          maxElements: 50000,
          maxBytes: 8_000_000
        })
      timings.svgExportMs = now() - svgStart
      if (
        engine.getViewport() !== camera ||
        !png.dataUrl.startsWith('data:image/png') ||
        !svg.svg.includes('<svg')
      )
        throw new Error(
          'Combined export changed the camera or returned invalid content.'
        )
      exports = {
        pngBytes: png.dataUrl.length,
        pngWidth: png.width,
        pngHeight: png.height,
        pngOmittedLayers: png.omittedLayerIds,
        pngAssetFallbacks: png.assetFallbacks?.length ?? 0,
        svgBytes: svg.svg.length,
        svgRasterVisuals: svg.rasterVisualIds.length,
        svgOmittedLayers: svg.omittedLayerIds
      }
    }
    if (settings.exerciseWorker !== false) {
      const workerStart = now()
      const worker = createBrowserWorkerForceLayout({
        iterations: 10,
        seed: 82,
        workerFactory(url) {
          const native = new Worker(url, { type: 'module' }),
            release = ledger.acquire('workers')
          let active = true
          notePeak()
          function listen(
            type: 'message',
            listener: (event: MessageEvent<unknown>) => void
          ): void
          function listen(
            type: 'error',
            listener: (event: ErrorEvent) => void
          ): void
          function listen(
            type: 'messageerror',
            listener: (event: MessageEvent<unknown>) => void
          ): void
          function listen(
            type: 'message' | 'error' | 'messageerror',
            listener:
              | ((event: MessageEvent<unknown>) => void)
              | ((event: ErrorEvent) => void)
          ) {
            native.addEventListener(type, listener as EventListener)
          }
          return {
            postMessage: (message) => native.postMessage(message),
            addEventListener: listen,
            terminate() {
              if (active) {
                active = false
                try {
                  native.terminate()
                } finally {
                  release()
                }
              }
            }
          } satisfies BrowserWorkerLike
        }
      })
      const pending = worker.run(engine.snapshot())
      worker.dispose()
      await Promise.resolve(pending).catch(() => {})
      timings.workerCancelMs = now() - workerStart
    }
    notePeak()
    // Dispose while a real fetch and a camera animation are active.
    phase = 'dispose'
    const finalFacts = {
      sourceNodes: engine.snapshot().nodes.length,
      sourceEdges: engine.snapshot().edges.length
    }
    const late = loader.load(engine.snapshot().nodes[0].id)
    await Promise.resolve()
    const animation = engine.animateViewport(
      {
        center: {
          x: engine.getViewport().center.x + 4,
          y: engine.getViewport().center.y
        }
      },
      { durationMs: 100, scheduler: clock }
    )
    const versionBeforeDispose = engine.snapshot().version,
      report = bundled.getBundlingReport()
    const bundling = report
      ? {
          status: report.status,
          fallbackReason: report.fallbackReason,
          bundles: report.bundles.length,
          individualEdgeCount: report.individualEdgeCount,
          metrics: report.metrics
        }
      : null
    dispose()
    await Promise.all([late, animation.finished])
    await transportIdle()
    await Promise.resolve()
    await Promise.resolve()
    if (engine.store.snapshot().version !== versionBeforeDispose)
      throw new Error(
        'A disposed combined session published a late graph mutation.'
      )
    ledger.assertEmpty()
    if (
      host.childElementCount !== 0 ||
      auxiliary.childElementCount !== 0 ||
      assetCache.size !== 0 ||
      assetCache.retainedPixels !== 0 ||
      loader.getPendingCount() !== 0 ||
      renderHandles.size !== 0
    )
      throw new Error(
        'Combined disposal retained DOM, image cache or pending loader work.'
      )
    return {
      fixture: fixture.facts,
      options: fixture.config,
      viewport: {
        width: Math.min(1200, window.innerWidth),
        height: 650,
        devicePixelRatio: window.devicePixelRatio
      },
      baseFacts,
      finalFacts,
      routes: routeFacts,
      bundling,
      measurements: timings,
      frames,
      frameOverflow,
      exports,
      ownership: {
        peak: peakResources,
        final: ledger.snapshot(),
        hostChildren: host.childElementCount,
        auxiliaryChildren: auxiliary.childElementCount,
        imageEntries: assetCache.size,
        retainedImagePixels: assetCache.retainedPixels,
        pendingLoads: loader.getPendingCount()
      },
      limitations:
        'Local instrumented public API boundaries. Primary pipeline includes renderer geometry/labels/drawing; auxiliary layer timing includes HTML/minimap/group layer work. RAF is not physical paint. Bounded routing ignores nodes outside the declared subgraph. No graph-size/FPS/support guarantee.'
    }
  } finally {
    dispose()
  }
}
