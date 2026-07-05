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

export const enginePackageName = '@graphora/engine'

export const enginePackageInfo: PackageInfo = {
  name: enginePackageName,
  area: 'engine'
}

export const enginePackageDependencies = [corePackageName] as const

export interface GraphEngineRenderer<NodeData = unknown, EdgeData = unknown> {
  mount?(container: HTMLElement): void
  unmount?(): void
  destroy?(): void
  render?(snapshot: GraphSnapshot<NodeData, EdgeData>): void
}

export interface GraphEngineLayout<NodeData = unknown, EdgeData = unknown> {
  run?(snapshot: GraphSnapshot<NodeData, EdgeData>): void | Promise<void>
}

export interface GraphEngineOptions<NodeData = unknown, EdgeData = unknown> {
  graph?: RawGraph<NodeData, EdgeData>
  store?: GraphStore<NodeData, EdgeData>
  renderer?: GraphEngineRenderer<NodeData, EdgeData>
  layout?: GraphEngineLayout<NodeData, EdgeData>
}

export class GraphEngine<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphEventTarget<NodeData, EdgeData> {
  readonly store: GraphStore<NodeData, EdgeData>

  private readonly renderer?: GraphEngineRenderer<NodeData, EdgeData>
  private readonly layout?: GraphEngineLayout<NodeData, EdgeData>
  private readonly cleanups = new Set<Unsubscribe>()
  private mounted = false
  private destroyed = false

  constructor(options: GraphEngineOptions<NodeData, EdgeData> = {}) {
    this.store = options.store ?? createGraphStore(options.graph)
    this.renderer = options.renderer
    this.layout = options.layout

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

    this.renderer?.mount?.(container)
    this.mounted = true
    this.runLayout()
    this.render()
  }

  unmount(): void {
    if (!this.mounted) {
      return
    }

    this.renderer?.unmount?.()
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

    this.renderer?.render?.(this.snapshot())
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
}

export function createGraphEngine<NodeData = unknown, EdgeData = unknown>(
  options: GraphEngineOptions<NodeData, EdgeData> = {}
): GraphEngine<NodeData, EdgeData> {
  return new GraphEngine(options)
}
