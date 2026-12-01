import {
  GraphEngine,
  SavedViewRestoreError,
  captureSavedView,
  parseSavedView,
  restoreSavedView,
  type GraphViewEdgeAggregation,
  type GraphViewFilter,
  type SavedViewEdgeAggregationCodec,
  type SavedViewFilterCodec,
  type SavedViewJson,
  type SavedViewOptions
} from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

type Traffic = { protocol: string; requests: number }
export type BookmarkAction =
  | 'aggregate'
  | 'project'
  | 'change'
  | 'restore'
  | 'unregistered'
  | 'broken presentation'

function trafficAggregation(
  id: string,
  maxEdges: number
): GraphViewEdgeAggregation<unknown, Traffic> {
  return {
    id,
    maxEdges,
    key: (edge) => [edge.data?.protocol ?? 'unknown'],
    weight: (edge) => edge.data?.requests ?? 0
  }
}

function visibleService(
  id: string,
  hiddenNode: string
): GraphViewFilter<unknown, Traffic> {
  return {
    id,
    kind: 'node-filter',
    enabled: true,
    predicate: (node, { edges }) => {
      if (node.id === hiddenNode && hiddenNode !== 'archive') return false
      return (
        node.id !== 'archive' || edges.some((edge) => edge.source === node.id)
      )
    }
  }
}

function getSetting(value: SavedViewJson, property: string) {
  return value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.hasOwn(value, property)
    ? (value as { readonly [key: string]: SavedViewJson })[property]
    : undefined
}

const trafficCodec: SavedViewEdgeAggregationCodec<unknown, Traffic> = {
  id: 'protocol-requests-v1',
  encode: ({ maxEdges }) => ({ maxEdges: maxEdges ?? 30 }),
  decode(value, descriptor) {
    const maxEdges = getSetting(value, 'maxEdges')
    if (typeof maxEdges !== 'number')
      throw new Error('The traffic budget is missing.')
    return trafficAggregation(descriptor.id, maxEdges)
  }
}

const filterCodec: SavedViewFilterCodec<unknown, Traffic> = {
  id: 'hide-isolated-service-v1',
  encode: (filter) => ({
    hiddenNode: filter.id === 'hide-proxy' ? 'proxy' : 'archive'
  }),
  decode(value, descriptor) {
    const name = getSetting(value, 'hiddenNode')
    if (typeof name !== 'string')
      throw new Error('The service name is missing.')
    return visibleService(descriptor.id, name)
  }
}

export function mountSavedServiceView(
  host: HTMLElement,
  publish: (result: unknown) => void
) {
  const viewportConstraints = {
    panExtent: { minX: -170, minY: -110, maxX: 170, maxY: 110 }
  }
  const engine = new GraphEngine<unknown, Traffic>({
    graph: {
      nodes: [
        { id: 'edge', label: 'Edge service', position: { x: -90, y: 0 } },
        { id: 'proxy', label: 'Proxy', position: { x: 0, y: 0 } },
        { id: 'store', label: 'Storage', position: { x: 90, y: 0 } },
        { id: 'archive', label: 'Archive', position: { x: 0, y: 60 } }
      ],
      edges: [
        {
          id: 'first',
          source: 'edge',
          target: 'proxy',
          data: { protocol: 'http', requests: 2 }
        },
        {
          id: 'second',
          source: 'edge',
          target: 'proxy',
          data: { protocol: 'http', requests: 3 }
        },
        {
          id: 'last',
          source: 'proxy',
          target: 'store',
          data: { protocol: 'http', requests: 5 }
        }
      ]
    },
    viewportConstraints,
    renderer: new CanvasGraphRenderer()
  })
  engine.mount(host)
  let saved: ReturnType<typeof captureSavedView> | undefined
  let broken = false
  let disposals = 0
  const options: SavedViewOptions<unknown, Traffic> & { layoutId: string } = {
    codecs: [filterCodec],
    filterCodecIds: {
      'hide-archive': filterCodec.id,
      'hide-proxy': filterCodec.id
    },
    edgeAggregationCodecs: [trafficCodec],
    edgeAggregationCodecId: trafficCodec.id,
    layoutIds: ['service-chain'],
    layoutId: 'service-chain',
    presentationCodec: {
      id: 'canvas-opacity-v1',
      capture: () => ({ opacity: Number(host.style.opacity || '1') }),
      prepare(config, { state }) {
        const opacity = getSetting(config, 'opacity')
        return {
          begin() {},
          apply() {
            if (broken || typeof opacity !== 'number')
              throw new Error('The Canvas appearance could not be restored.')
            host.style.opacity = String(opacity)
            return { opacity, capturedLayoutId: state.layoutId }
          },
          dispose() {
            disposals++
          }
        }
      }
    }
  }
  const record = () => {
    const snapshot = engine.viewSnapshot()
    const configuration = engine.getViewConfiguration()
    return {
      nodes: snapshot.nodes.map(({ id }) => id),
      routeProjection: configuration.projection?.id,
      routeAggregation: configuration.edgeAggregation?.id,
      edgeWitnesses: snapshot.provenance.edges.map((entry) => {
        if (entry.kind === 'projection')
          return {
            kind: entry.kind,
            vertices: entry.sourceNodeKeys,
            links: entry.sourceEdgeKeys
          }
        if (entry.kind === 'source')
          return {
            kind: entry.kind,
            visibleKey: entry.visibleKey,
            vertices: entry.sourceNodeKeys,
            links: entry.sourceEdgeKeys
          }
        return {
          kind: entry.kind,
          visibleKey: entry.visibleKey,
          count: entry.aggregation?.count,
          vertices: entry.sourceNodeKeys
        }
      }),
      selected: engine.getInteractionState().selectedNodeIds
    }
  }
  function report(action: string, result?: unknown) {
    engine.render()
    publish({
      action,
      visible: record(),
      camera: engine.getViewport().center,
      opacity: Number(host.style.opacity || '1'),
      disposals,
      saved: saved && {
        filters: saved.filters.map(({ id, enabled, config, codecId }) => ({
          id,
          enabled,
          config,
          codecId
        })),
        projection: saved.projection?.id,
        edgeAggregation: saved.edgeAggregation && {
          id: saved.edgeAggregation.id,
          codecId: saved.edgeAggregation.codecId,
          config: saved.edgeAggregation.config
        },
        presentation: saved.presentation?.codecId,
        layoutId: saved.layoutId,
        focused: {
          nodeId: saved.interaction.focusedNodeId,
          edgeId: saved.interaction.focusedEdgeId
        }
      },
      result
    })
  }
  function update(action: BookmarkAction) {
    broken = action === 'broken presentation'
    try {
      if (action === 'aggregate' || action === 'project') {
        engine.setViewProjection(undefined)
        engine.setViewEdgeAggregation(undefined)
        engine.setViewFilters([
          action === 'aggregate'
            ? visibleService('hide-archive', 'archive')
            : visibleService('hide-proxy', 'proxy')
        ])
        if (action === 'aggregate')
          engine.setViewEdgeAggregation(
            trafficAggregation('request-protocols', 30)
          )
        else
          engine.setViewProjection({
            id: 'dependency-path',
            terminalNodeIds: ['edge', 'store'],
            viaNodeIds: ['proxy'],
            edgeIds: ['first', 'second', 'last']
          })
        engine.setInteractionState({
          selectedNodeIds: ['edge'],
          focusedNodeId: 'edge',
          focusedEdgeId: null
        })
        host.style.opacity = '0.85'
        saved = parseSavedView(
          JSON.stringify(captureSavedView(engine, options))
        )
        report(action)
      } else if (action === 'change') {
        engine.setViewEdgeAggregation(undefined)
        engine.setViewProjection(undefined)
        const filtered = saved?.projection
          ? visibleService('hide-proxy', 'proxy')
          : visibleService('hide-archive', 'archive')
        engine.updateViewFilter(filtered.id, { ...filtered, enabled: false })
        engine.setInteractionState({ selectedNodeIds: [] })
        host.style.opacity = '1'
        report(action)
      } else if (saved) {
        const optionsForRestore =
          action === 'unregistered'
            ? { ...options, edgeAggregationCodecs: [] }
            : options
        const result = restoreSavedView(
          engine,
          {
            ...saved,
            camera: { ...saved.camera, center: { x: 1000, y: 1000 } }
          },
          optionsForRestore
        )
        report(action, {
          centerClamped: result.centerClamped,
          layoutId: result.layoutId,
          appliedPhases: result.appliedPhases,
          presentation: result.presentationReport
        })
      }
    } catch (error) {
      if (error instanceof SavedViewRestoreError) {
        const diagnostic = structuredClone({
          phase: error.phase,
          phases: error.appliedPhases,
          cause: String(error.cause)
        })
        const received = new SavedViewRestoreError(
          diagnostic.phase,
          diagnostic.phases,
          diagnostic.cause
        )
        report(action, {
          error: received.message,
          phase: received.phase,
          published: received.appliedPhases,
          cause: String(received.cause)
        })
      } else
        report(action, {
          error: error instanceof Error ? error.message : String(error)
        })
    }
  }
  report('ready')
  return { update, destroy: () => engine.destroy() }
}
