import {
  corePackageName,
  createGraphStore,
  type GraphEvent,
  type GraphEventTarget,
  type GraphMutationResult,
  type GraphSnapshot,
  type GraphStore,
  type PackageInfo,
  type RawGraph,
  type Unsubscribe
} from '@graphora/core'
import {
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  createViewport,
  rendererPackageName,
  type GraphRenderer,
  type RenderEdge,
  type RenderLabel,
  type RenderNode,
  type RenderSnapshot,
  type ViewportState,
  type WorldPoint
} from '@graphora/renderer'

export const enginePackageName = '@graphora/engine'

export const enginePackageInfo: PackageInfo = {
  name: enginePackageName,
  area: 'engine'
}

export const enginePackageDependencies = [
  corePackageName,
  rendererPackageName
] as const

export type GraphEngineRenderer<
  NodeData = unknown,
  EdgeData = unknown
> = GraphRenderer<NodeData, EdgeData>

export interface GraphEngineLayout<NodeData = unknown, EdgeData = unknown> {
  run?(snapshot: GraphSnapshot<NodeData, EdgeData>): void | Promise<void>
}

export interface GraphEngineOptions<NodeData = unknown, EdgeData = unknown> {
  graph?: RawGraph<NodeData, EdgeData>
  store?: GraphStore<NodeData, EdgeData>
  renderer?: GraphRenderer<NodeData, EdgeData>
  layout?: GraphEngineLayout<NodeData, EdgeData>
  viewport?: ViewportState
}

export class GraphEngine<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphEventTarget<NodeData, EdgeData> {
  readonly store: GraphStore<NodeData, EdgeData>

  private readonly renderer?: GraphRenderer<NodeData, EdgeData>
  private readonly layout?: GraphEngineLayout<NodeData, EdgeData>
  private viewport: ViewportState
  private readonly cleanups = new Set<Unsubscribe>()
  private mounted = false
  private destroyed = false

  constructor(options: GraphEngineOptions<NodeData, EdgeData> = {}) {
    this.store = options.store ?? createGraphStore(options.graph)
    this.renderer = options.renderer
    this.layout = options.layout
    this.viewport = options.viewport ?? createViewport()

    if (options.store && options.graph) {
      this.store.loadGraph(options.graph)
    }

    this.trackCleanup(
      this.store.on('graph:changed', () => {
        if (this.destroyed || !this.mounted) {
          return
        }

        this.runLayout()
        this.render()
      })
    )
  }

  mount(container: HTMLElement): void {
    this.assertActive()

    if (this.mounted) {
      this.unmount()
    }

    this.renderer?.mount(container)
    this.mounted = true
    this.runLayout()
    this.render()
  }

  unmount(): void {
    if (!this.mounted) {
      return
    }

    this.renderer?.unmount()
    this.mounted = false
  }

  destroy(): void {
    if (this.destroyed) {
      return
    }

    for (const cleanup of [...this.cleanups]) {
      cleanup()
    }
    this.cleanups.clear()

    this.unmount()
    this.renderer?.destroy?.()
    this.destroyed = true
  }

  loadGraph(graph: RawGraph<NodeData, EdgeData>): GraphMutationResult {
    this.assertActive()

    return this.store.loadGraph(graph)
  }

  snapshot(): GraphSnapshot<NodeData, EdgeData> {
    return this.store.snapshot()
  }

  render(): void {
    this.assertActive()

    this.renderer?.render(this.createRenderSnapshot())
  }

  runLayout(): void | Promise<void> {
    this.assertActive()

    return this.layout?.run?.(this.snapshot())
  }

  on<TType extends GraphEvent<NodeData, EdgeData>['type']>(
    type: TType,
    handler: (
      event: Extract<GraphEvent<NodeData, EdgeData>, { type: TType }>
    ) => void
  ): Unsubscribe {
    this.assertActive()

    return this.trackCleanup(this.store.on(type, handler))
  }

  onAny(handler: (event: GraphEvent<NodeData, EdgeData>) => void): Unsubscribe {
    this.assertActive()

    return this.trackCleanup(this.store.onAny(handler))
  }

  private trackCleanup(cleanup: Unsubscribe): Unsubscribe {
    let active = true
    const trackedCleanup = (): void => {
      if (!active) {
        return
      }

      active = false
      this.cleanups.delete(trackedCleanup)
      cleanup()
    }

    this.cleanups.add(trackedCleanup)

    return trackedCleanup
  }

  private assertActive(): void {
    if (this.destroyed) {
      throw new Error('GraphEngine has been destroyed.')
    }
  }

  private createRenderSnapshot(): RenderSnapshot<NodeData, EdgeData> {
    const snapshot = this.snapshot()
    const nodePositions = new Map<string, WorldPoint>()
    const nodes = snapshot.nodes.map((node): RenderNode<NodeData> => {
      const position = node.position ?? { x: 0, y: 0 }

      nodePositions.set(node.key, position)

      return {
        id: node.id,
        key: node.key,
        position,
        radius: DEFAULT_RENDER_THEME.node.radius,
        size: {
          width: DEFAULT_RENDER_THEME.node.radius * 2,
          height: DEFAULT_RENDER_THEME.node.radius * 2
        },
        label: node.label,
        data: node.data,
        attributes: node.attributes,
        needsLayout: node.needsLayout,
        style: DEFAULT_RENDER_THEME.node
      }
    })
    const edges = snapshot.edges.map((edge): RenderEdge<EdgeData> => ({
      id: edge.id,
      key: edge.key,
      sourceId: edge.source,
      targetId: edge.target,
      sourceKey: edge.sourceKey,
      targetKey: edge.targetKey,
      sourcePoint: nodePositions.get(edge.sourceKey) ?? { x: 0, y: 0 },
      targetPoint: nodePositions.get(edge.targetKey) ?? { x: 0, y: 0 },
      label: edge.label,
      data: edge.data,
      attributes: edge.attributes,
      directed: edge.directed,
      style: DEFAULT_RENDER_THEME.edge
    }))

    return {
      viewport: this.viewport,
      nodes,
      edges,
      labels: createRenderLabels(nodes, edges),
      theme: DEFAULT_RENDER_THEME,
      interaction: DEFAULT_INTERACTION_RENDER_STATE,
      version: snapshot.version
    }
  }
}

export function createGraphEngine<NodeData = unknown, EdgeData = unknown>(
  options: GraphEngineOptions<NodeData, EdgeData> = {}
): GraphEngine<NodeData, EdgeData> {
  return new GraphEngine(options)
}

function createRenderLabels<NodeData, EdgeData>(
  nodes: readonly RenderNode<NodeData>[],
  edges: readonly RenderEdge<EdgeData>[]
): readonly RenderLabel[] {
  const labels: RenderLabel[] = []

  for (const node of nodes) {
    if (node.label === undefined) {
      continue
    }

    labels.push({
      id: `node:${node.key}:label`,
      ownerType: 'node',
      ownerId: node.id,
      ownerKey: node.key,
      text: node.label,
      position: node.position,
      style: DEFAULT_RENDER_THEME.label
    })
  }

  for (const edge of edges) {
    if (edge.label === undefined) {
      continue
    }

    labels.push({
      id: `edge:${edge.key}:label`,
      ownerType: 'edge',
      ownerId: edge.id,
      ownerKey: edge.key,
      text: edge.label,
      position: {
        x: (edge.sourcePoint.x + edge.targetPoint.x) / 2,
        y: (edge.sourcePoint.y + edge.targetPoint.y) / 2
      },
      style: DEFAULT_RENDER_THEME.label
    })
  }

  return labels
}
