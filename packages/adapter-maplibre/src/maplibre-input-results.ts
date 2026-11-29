import type { GraphEngine } from '@graphspotlight/engine'
import {
  searchGraph,
  type GraphResultListState
} from '@graphspotlight/interactions'
import type { GeoInputResultOptions } from './maplibre-input-types.js'
import { GeoAdapterError, type MapLibreAdapter } from './maplibre-types.js'
import { ownRecord } from './maplibre-validation.js'

const budgets = {
  maxCandidates: [5000, 20000],
  maxRows: [200, 1000],
  maxQueryUnits: [256, 1024],
  maxLabelUnits: [256, 4096],
  maxTextUnits: [1048576, 8388608]
} as const
/** One memoized plain result model; search and semantic DOM remain existing public helpers. */
export function createGeoInputResults<N, E>(
  engine: GraphEngine<N, E>,
  geo: Pick<MapLibreAdapter<N, E>, 'getState'>,
  owns: () => boolean
) {
  let cache: {
    signature: string
    version: number
    view: object
    anchors: unknown
    nodeText: unknown
    edgeText: unknown
    value: GraphResultListState
  } | null = null
  return {
    clear() {
      cache = null
    },
    read(
      configuration: GeoInputResultOptions<N, E> = {}
    ): GraphResultListState {
      if (!owns() || engine.getDiagnostics().runtime.destroyed)
        throw new GeoAdapterError('state', 'Input attachment retired.')
      const config = ownRecord(configuration, [
          'query',
          'nodeText',
          'edgeText',
          ...Object.keys(budgets)
        ]),
        limits = {} as Record<keyof typeof budgets, number>
      for (const key of Object.keys(budgets) as (keyof typeof budgets)[]) {
        const value = config[key] === undefined ? budgets[key][0] : config[key]
        if (
          typeof value !== 'number' ||
          !Number.isSafeInteger(value) ||
          value < 1 ||
          value > budgets[key][1]
        )
          throw new GeoAdapterError(
            'options',
            'Result work limit exceeds its hard ceiling.'
          )
        limits[key] = value
      }
      const query = config.query === undefined ? '' : config.query
      if (typeof query !== 'string' || query.length > limits.maxQueryUnits)
        throw new GeoAdapterError(
          'limit',
          'Search query exceeds its text budget.'
        )
      for (const key of ['nodeText', 'edgeText'])
        if (config[key] !== undefined && typeof config[key] !== 'function')
          throw new GeoAdapterError(
            'options',
            'Search text readers must be functions.'
          )
      const snapshot = engine.snapshot(),
        view = engine.viewSnapshot(),
        anchors = geo.getState().anchors,
        signature = JSON.stringify([query, limits])
      if (
        cache &&
        cache.signature === signature &&
        cache.version === snapshot.version &&
        cache.view === view &&
        cache.anchors === anchors &&
        cache.nodeText === config.nodeText &&
        cache.edgeText === config.edgeText
      )
        return cache.value
      cache = null
      const guard = () => {
        if (
          !owns() ||
          engine.getDiagnostics().runtime.destroyed ||
          engine.snapshot().version !== snapshot.version ||
          engine.viewSnapshot() !== view ||
          geo.getState().anchors !== anchors
        )
          throw new GeoAdapterError(
            'stale',
            'Search source or attachment changed.'
          )
      }
      if (snapshot.nodes.length + snapshot.edges.length > limits.maxCandidates)
        return Object.freeze({
          status: 'error',
          message: 'Source candidates exceed the configured search budget.',
          rows: Object.freeze([])
        })
      let retained = query.length
      const text = (value: unknown): string => {
        if (
          typeof value !== 'string' ||
          value.length > limits.maxLabelUnits ||
          (retained += value.length) > limits.maxTextUnits
        )
          throw new GeoAdapterError(
            'limit',
            'Search text exceeds its configured budget.'
          )
        return value
      }
      // Admit ID/label/end-point text before the existing search allocates joined strings.
      for (const node of snapshot.nodes) {
        text(String(node.id))
        if (node.label !== undefined) text(node.label)
      }
      for (const edge of snapshot.edges) {
        text(String(edge.id))
        text(String(edge.source))
        text(String(edge.target))
        if (edge.label !== undefined) text(edge.label)
      }
      const nodeText = config.nodeText as GeoInputResultOptions<
          N,
          E
        >['nodeText'],
        edgeText = config.edgeText as GeoInputResultOptions<N, E>['edgeText']
      const matches = searchGraph(snapshot, query, {
        ...(nodeText
          ? {
              nodeText: (node) => {
                const value = text(nodeText(node))
                guard()
                return value
              }
            }
          : {}),
        ...(edgeText
          ? {
              edgeText: (edge) => {
                const value = text(edgeText(edge))
                guard()
                return value
              }
            }
          : {})
      })
      guard()
      const visibleNodes = new Set(
          view.provenance.nodes
            .filter((item) => item.kind === 'source')
            .map((item) => item.visibleKey)
        ),
        visibleEdges = new Set(
          view.provenance.edges
            .filter((item) => item.kind === 'source')
            .map((item) => item.visibleKey)
        ),
        nodeAnchors = new Map(anchors?.nodes.map((item) => [item.key, item])),
        eligibleEdges = new Set(anchors?.eligibleEdgeKeys),
        omitted = new Map(
          geo
            .getState()
            .omissions.map((item) => [
              `${item.ownerType}:${item.key}`,
              item.reason
            ])
        )
      const rows = Object.freeze(
        matches.slice(0, limits.maxRows).map((item) => {
          const node = item.target.type === 'node',
            key = String(
              node
                ? item.target.type === 'node'
                  ? item.target.nodeId
                  : ''
                : item.target.type === 'edge'
                  ? item.target.edgeId
                  : ''
            ),
            visible = (node ? visibleNodes : visibleEdges).has(key),
            anchor = node ? nodeAnchors.get(key) : undefined,
            outcome = !visible
              ? 'filtered from the graph view'
              : (omitted.get(item.key) ??
                (node
                  ? (anchor?.status ?? 'anchor diagnostics pending')
                  : anchors
                    ? eligibleEdges.has(key)
                      ? 'valid endpoint anchors'
                      : 'omitted-edge: endpoint-anchor'
                    : 'anchor diagnostics pending'))
          return Object.freeze({
            ...item,
            label: text(
              item.label.trim()
                ? item.label
                : `${node ? 'Node' : 'Edge'} ${JSON.stringify(key)}`
            ),
            description: outcome,
            available: true,
            unavailableReason: null
          })
        })
      )
      const value: GraphResultListState = Object.freeze({
        status: matches.length
          ? matches.length > limits.maxRows
            ? 'filtered'
            : 'ready'
          : 'empty',
        message: `${matches.length} source matches. ${matches.length > rows.length ? `Showing the first ${rows.length}; refine the search to see remaining matches.` : 'All matches shown.'} Selection and details remain available without geographic anchors.`,
        rows
      })
      cache = {
        signature,
        version: snapshot.version,
        view,
        anchors,
        nodeText,
        edgeText,
        value
      }
      return value
    }
  }
}
