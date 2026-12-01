import { createGraphStore } from '@graphspotlight/core'
import {
  freezeLayoutGeometrySnapshot,
  type LayoutGeometrySnapshot
} from '@graphspotlight/layouts'
import {
  DEFAULT_ELK_LAYOUT_DIRECTION,
  DEFAULT_ELK_LAYOUT_EDGE_ROUTING,
  DEFAULT_ELK_LAYOUT_EDGE_SPACING,
  DEFAULT_ELK_LAYOUT_MODEL_ORDER,
  DEFAULT_ELK_LAYOUT_NODE_SPACING,
  DEFAULT_ELK_LAYOUT_RANK_SPACING,
  ElkLayout,
  ElkLayoutUnsupportedError,
  createElkWorkerEngine,
  elkLayoutSupport,
  layoutElkPackageName,
  preflightElkLayout,
  type ElkJsonEdge,
  type ElkJsonEdgeSection,
  type ElkJsonNode,
  type ElkJsonPoint,
  type ElkLayoutDirection,
  type ElkLayoutIssue,
  type ElkLayoutIssueCode,
  type ElkLayoutModelOrder,
  type ElkLayoutOptions,
  type ElkLayoutRequirements,
  type ElkWorkerPort,
  type ResolvedElkLayoutOptions
} from '@graphspotlight/layout-elk'

const snapshot = createGraphStore({
  nodes: [{ id: 'api' }, { id: 'audit' }, { id: 'db' }],
  edges: [
    { id: 'logged', source: 'api', target: 'audit' },
    { id: 'written', source: 'audit', target: 'db' }
  ]
}).snapshot()

const geometry: LayoutGeometrySnapshot = freezeLayoutGeometrySnapshot({
  units: 'world',
  provenance: {
    graphVersion: snapshot.version,
    styleRevision: 1,
    metricsRevision: 1
  },
  nodes: snapshot.nodes.map(({ id, key }, index) => ({
    id,
    key,
    size: { width: 54 + index * 16, height: 32 },
    padding: { top: 4, right: 8, bottom: 4, left: 8 }
  })),
  labels: []
})

function point({ x, y }: ElkJsonPoint) {
  return { x, y }
}
function section({ id, startPoint, endPoint, bendPoints }: ElkJsonEdgeSection) {
  return {
    id,
    startPoint: point(startPoint),
    endPoint: point(endPoint),
    bendPoints: bendPoints?.map(point)
  }
}
function edge({ id, sources, targets, sections }: ElkJsonEdge) {
  return { id, sources, targets, sections: sections?.map(section) }
}
function box({ id, x, y, width, height }: ElkJsonNode) {
  return { id, x, y, width, height }
}
function graph({
  id,
  width,
  height,
  layoutOptions,
  children,
  edges
}: ElkJsonNode) {
  return {
    id,
    width,
    height,
    layoutOptions,
    children: children?.map(box),
    edges: edges?.map(edge)
  }
}
function issue({ code, message }: ElkLayoutIssue) {
  const reject: ElkLayoutIssueCode = code
  return { code: reject, message }
}
function readOptions({
  direction,
  rankSpacing,
  nodeSpacing,
  edgeSpacing,
  edgeRouting,
  modelOrder,
  center
}: ResolvedElkLayoutOptions) {
  return {
    direction,
    rankSpacing,
    nodeSpacing,
    edgeSpacing,
    edgeRouting,
    modelOrder,
    center
  }
}

export async function runElkArrangement(
  horizontal: boolean,
  unsupported: boolean,
  signal: AbortSignal
) {
  const requirements: ElkLayoutRequirements = unsupported
    ? { fixedNodeKeys: ['api', 'unknown'], ports: true, compound: true }
    : {}
  const preflight = preflightElkLayout(snapshot, requirements)
  const worker = new Worker(
    new URL('./elk-arrangement-worker.ts', import.meta.url),
    { type: 'module' }
  )
  const activity = { sent: 0, listening: 0 }
  type AddListener = Parameters<ElkWorkerPort['addEventListener']>[1]
  type RemovedEvent = Parameters<
    Parameters<ElkWorkerPort['removeEventListener']>[1]
  >[0]
  const byListener = new Map<AddListener, (event: MessageEvent) => void>()

  const port: ElkWorkerPort = {
    postMessage(message) {
      activity.sent++
      worker.postMessage(message)
    },
    addEventListener(type, listener) {
      activity.listening++
      const forward = (event: MessageEvent) => {
        const reply: RemovedEvent['data'] = event.data
        listener({ data: reply })
      }
      byListener.set(listener, forward)
      worker.addEventListener(type, forward)
    },
    removeEventListener(type, listener) {
      activity.listening--
      const forward = byListener.get(listener)
      if (forward) worker.removeEventListener(type, forward)
      byListener.delete(listener)
    }
  }
  const workerEngine = createElkWorkerEngine(port)
  const dispose = () => {
    workerEngine.dispose()
    worker.terminate()
  }
  signal.addEventListener('abort', dispose, { once: true })
  let reply: ElkJsonNode | undefined
  const direction: ElkLayoutDirection = horizontal
    ? 'LR'
    : DEFAULT_ELK_LAYOUT_DIRECTION
  const modelOrder: ElkLayoutModelOrder = horizontal
    ? 'nodes-and-edges'
    : DEFAULT_ELK_LAYOUT_MODEL_ORDER
  const options: ElkLayoutOptions = {
    ...requirements,
    elk: {
      async layout(request) {
        reply = await workerEngine.layout(request)
        return reply
      }
    },
    direction,
    modelOrder,
    rankSpacing: DEFAULT_ELK_LAYOUT_RANK_SPACING,
    nodeSpacing: DEFAULT_ELK_LAYOUT_NODE_SPACING,
    edgeSpacing: DEFAULT_ELK_LAYOUT_EDGE_SPACING,
    edgeRouting: horizontal ? 'polyline' : DEFAULT_ELK_LAYOUT_EDGE_ROUTING,
    center: horizontal ? { x: 150, y: 60 } : { x: 0, y: 0 }
  }
  let result
  try {
    signal.throwIfAborted()
    const layout = new ElkLayout(options)
    type Box = NonNullable<Parameters<ElkLayout['createElkGraph']>[1]>[number]
    const boxes = geometry.nodes.map(({ size, padding }) => {
      const box: Box = {
        width: size.width + padding.left + padding.right,
        height: size.height + padding.top + padding.bottom
      }
      return box
    })
    const request = layout.createElkGraph(snapshot, boxes)
    const placed = await layout.run(snapshot, {
      signal,
      geometry,
      output: { edgeRoutes: 'required' }
    })
    result = {
      layout: layout.name,
      options: readOptions(layout.options),
      capabilities: {
        abortSignal: layout.capabilities.abortSignal,
        nodeGeometry: layout.capabilities.nodeGeometry,
        edgeRoutes: layout.capabilities.edgeRoutes,
        labelPlacements: layout.capabilities.labelPlacements
      },
      request: graph(request),
      reply: reply ? graph(reply) : null,
      positions: placed.positions,
      bounds: placed.bounds,
      routes: placed.edgeRoutes
    }
  } catch (error) {
    if (!(error instanceof ElkLayoutUnsupportedError)) throw error
    result = {
      rejected: new ElkLayoutUnsupportedError(preflight.issues).message,
      issues: error.issues.map(issue)
    }
  } finally {
    signal.removeEventListener('abort', dispose)
    dispose()
  }
  return {
    ...result,
    preflight: preflight.status,
    packageName: layoutElkPackageName,
    support: {
      algorithm: elkLayoutSupport.algorithm,
      supported: elkLayoutSupport.supported,
      unsupported: elkLayoutSupport.unsupported
    },
    activity
  }
}
