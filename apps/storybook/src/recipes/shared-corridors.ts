import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createEdgeBundlingRenderer,
  worldToScreen,
  type EdgeBundle,
  type EdgeBundleMember,
  type EdgeBundlePick,
  type EdgeBundlingOptions,
  type EdgeBundlingReport,
  type ScreenPoint
} from '@graphspotlight/renderer'

export type CorridorAction = 'bundle' | 'limit' | 'keep individual'

function member({
  id,
  key,
  sourceEdges,
  sourceId,
  targetId,
  sourceKey,
  targetKey
}: EdgeBundleMember) {
  return { id, key, sourceEdges, sourceId, targetId, sourceKey, targetKey }
}
function corridor({ id, directed, corridor, edges }: EdgeBundle) {
  return { id, directed, corridor, members: edges.map(member) }
}
function overview({
  status,
  fallbackReason,
  bundles,
  individualEdgeCount,
  individualEdgeKeys,
  individualKeysTruncated,
  metrics
}: EdgeBundlingReport) {
  return {
    status,
    fallbackReason,
    bundles: bundles.map(corridor),
    individualEdgeCount,
    individualEdgeKeys,
    individualKeysTruncated,
    metrics: {
      ...metrics,
      routedLength: metrics.routedLength,
      sharedCorridorLength: metrics.sharedCorridorLength
    }
  }
}
function hit({ bundle, distance }: EdgeBundlePick) {
  return { distance, links: bundle.edges.map(member) }
}

export function mountSharedCorridors(
  host: HTMLElement,
  report: (value: unknown) => void
) {
  const renderer = createEdgeBundlingRenderer(new CanvasGraphRenderer())
  const engine = createGraphEngine({
    renderer,
    graph: {
      nodes: [
        { id: 'a', label: 'North', position: { x: -148, y: -40 } },
        { id: 'b', label: 'West', position: { x: -133, y: -10 } },
        { id: 'c', label: 'East', position: { x: 150, y: -38 } },
        { id: 'd', label: 'South', position: { x: 135, y: -8 } }
      ],
      edges: [
        { id: 'north-east', source: 'a', target: 'c', directed: true },
        { id: 'west-east', source: 'b', target: 'c', directed: true },
        { id: 'west-south', source: 'b', target: 'd', directed: true },
        { id: 'local', source: 'a', target: 'b', directed: true }
      ]
    }
  })
  engine.mount(host)
  function publish(action: CorridorAction | 'pick', point?: ScreenPoint) {
    const current = renderer.getBundlingReport()
    const first = current?.bundles[0]
    let corridorPoint: ScreenPoint | undefined
    if (first) {
      const [source, target] = first.corridor
      corridorPoint = worldToScreen(engine.getViewport(), {
        x: (source.x + target.x) / 2,
        y: (source.y + target.y) / 2
      })
    }
    const selected = point ? renderer.pickBundle(point, { tolerance: 4 }) : null
    report({
      action,
      overview: current && overview(current),
      corridorPoint,
      picked: selected && hit(selected)
    })
  }
  const lifecycle = new AbortController()
  host.addEventListener(
    'click',
    (event) => {
      const bounds = host.getBoundingClientRect()
      publish('pick', {
        x: event.clientX - bounds.left,
        y: event.clientY - bounds.top
      })
    },
    { signal: lifecycle.signal }
  )
  function run(action: CorridorAction) {
    const policy: EdgeBundlingOptions = {
      enabled: true,
      cellSize: 180,
      minLength: 100,
      minEdges: action === 'keep individual' ? 4 : 2,
      maxNodes: action === 'limit' ? 3 : 40,
      maxSourceReferences: 64
    }
    renderer.setEdgeBundling(policy)
    engine.render()
    publish(action)
  }
  run('bundle')
  return {
    run,
    close() {
      lifecycle.abort()
      engine.destroy()
    }
  }
}
