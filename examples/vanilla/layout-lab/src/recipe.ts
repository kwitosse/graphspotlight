import type { GraphStyleRules } from '@graphspotlight/engine'
import type { GraphBounds, RawGraph } from '@graphspotlight/core'
import {
  createStableIncrementalLayout,
  diagnoseLayout,
  StableIncrementalFailure,
  type GraphLayout,
  type LayoutNodePosition,
  type LayoutResult
} from '@graphspotlight/layouts'

export const labModes = ['all', 'new', 'local'] as const
export type LabMode = (typeof labModes)[number]
export const labModeLabels: Record<LabMode, string> = {
  all: 'Full relayout',
  new: 'New nodes only',
  local: 'Local neighborhood'
}

export interface LabSettings {
  readonly anchor: string
  readonly pins: readonly string[]
  readonly region: number
  readonly spacing: number
  readonly axes: 'xy' | 'x' | 'y'
}

export interface LabComparison {
  readonly mode: LabMode
  readonly message: string
  readonly result?: LayoutResult
}

export function initialLabGraph(): RawGraph {
  return {
    nodes: [
      { id: 'gateway', label: 'Gateway', position: { x: -155, y: -55 } },
      { id: 'cache', label: 'Cache', position: { x: 10, y: 45 } },
      { id: 'storage', label: 'Storage', position: { x: 175, y: -35 } }
    ],
    edges: [
      {
        id: 'gateway-cache',
        source: 'gateway',
        target: 'cache',
        directed: true
      },
      {
        id: 'cache-storage',
        source: 'cache',
        target: 'storage',
        directed: true
      }
    ]
  }
}

export const neighborPage: RawGraph = {
  nodes: [
    { id: 'auth', label: 'Auth service' },
    { id: 'metrics', label: 'Metrics' },
    { id: 'audit', label: 'Audit queue' }
  ],
  edges: [
    { id: 'gateway-auth', source: 'gateway', target: 'auth', directed: true },
    {
      id: 'gateway-metrics',
      source: 'gateway',
      target: 'metrics',
      directed: true
    },
    { id: 'auth-audit', source: 'auth', target: 'audit', directed: true }
  ]
}

export function createLabComparison(
  settings: LabSettings,
  mode: LabMode,
  publish: (rows: readonly LabComparison[]) => void
): GraphLayout {
  return {
    name: 'Layout lab comparison',
    capabilities: { nodeGeometry: 'required', abortSignal: true },
    async run(snapshot, context) {
      const geometry = context?.geometry
      if (!geometry) throw new Error('Card geometry is unavailable.')
      const anchor = snapshot.nodes.find((node) => node.key === settings.anchor)
      const local = new Set(
        snapshot.edges.flatMap((edge) => {
          if (edge.sourceKey === settings.anchor) return [edge.targetKey]
          if (edge.targetKey === settings.anchor) return [edge.sourceKey]
          return []
        })
      )
      const baseline = snapshot.nodes.flatMap((node): LayoutNodePosition[] =>
        node.position
          ? [{ id: node.id, key: node.key, position: node.position }]
          : []
      )
      const rows: LabComparison[] = []
      for (const candidate of labModes) {
        context?.signal?.throwIfAborted()
        const movable = snapshot.nodes
          .filter(
            (node) =>
              !settings.pins.includes(node.key) &&
              (node.position === null ||
                candidate === 'all' ||
                (candidate === 'local' && local.has(node.key)))
          )
          .map((node) => node.key)
        if (!movable.length) {
          rows.push({ mode: candidate, message: 'No eligible nodes.' })
          continue
        }
        let bounds: GraphBounds | undefined
        if (candidate === 'local' && settings.region > 0) {
          if (!anchor?.position) {
            rows.push({
              mode: candidate,
              message: 'A bounded local layout requires a positioned anchor.'
            })
            continue
          }
          const { x, y } = anchor.position
          const radius = settings.region
          bounds = {
            minX: x - radius,
            minY: y - radius,
            maxX: x + radius,
            maxY: y + radius,
            width: radius * 2,
            height: radius * 2
          }
        }
        const solver = createStableIncrementalLayout({
          movableNodeKeys: movable,
          fixedNodeKeys: settings.pins,
          iterations: 64,
          stabilityStrength: 0.07,
          linkDistance: settings.spacing,
          allowedAxes: settings.axes,
          ...(bounds ? { regions: [{ nodeKeys: movable, bounds }] } : {})
        })
        try {
          const result = await solver.run(snapshot, context)
          const patched = new Map(
            [...baseline, ...result.positions].map((position) => [
              position.key,
              position
            ])
          )
          if (patched.size !== snapshot.nodes.length) {
            rows.push({
              mode: candidate,
              message: 'Conflict: some nodes have no candidate position.'
            })
            continue
          }
          const report = diagnoseLayout({
            positions: [...patched.values()],
            expectedProvenance: geometry.provenance,
            baseline,
            geometry,
            hardPinKeys: settings.pins,
            unchangedKeys: baseline
              .filter((node) => !movable.includes(node.key))
              .map((node) => node.key)
          })
          const growth = solver.getReport()
          const drift = growth.displacement?.max ?? 0
          const summary = `${growth.newlyPositionedCount} new · ${drift.toFixed(1)} max drift (world units)`
          if (report.workLimitReached || !report.overlaps.complete) {
            rows.push({
              mode: candidate,
              message: `Limit: overlap verification incomplete · ${summary}`
            })
          } else if (
            report.pins.observedViolations ||
            report.unchanged.observedViolations ||
            report.overlaps.observedViolations
          ) {
            const pairs = report.overlaps.examples
              .map(({ ids }) => ids.join(' / '))
              .join(', ')
            rows.push({
              mode: candidate,
              message: `Conflict: protected position or card clearance (${pairs || 'protected coordinates'}) · ${summary}`
            })
          } else {
            rows.push({ mode: candidate, result, message: summary })
          }
        } catch (error) {
          context?.signal?.throwIfAborted()
          if (!(error instanceof StableIncrementalFailure)) throw error
          const { status, reason, conflictKeys } = error.report
          const label = status === 'limited' ? 'Limit' : 'Conflict'
          rows.push({
            mode: candidate,
            message: `${label}: ${reason ?? status}${conflictKeys.length ? ` (${conflictKeys.join(', ')})` : ''}.`
          })
        } finally {
          solver.dispose()
        }
      }
      context?.signal?.throwIfAborted()
      publish(rows)
      const selected = rows.find((row) => row.mode === mode)!
      if (!selected.result) throw new Error(selected.message)
      return selected.result
    }
  }
}

export const labPreviewOptions = {
  fitToView: false,
  measureNodes: { padding: 4 }
} as const

export const labTheme = {
  node: {
    shape: 'rounded-rect',
    radius: 23,
    fill: '#14756b',
    stroke: '#12463d',
    strokeWidth: 2
  },
  edge: { stroke: '#607784', strokeWidth: 2 },
  label: { fontSize: 14 },
  backgroundColor: '#f1f6f6'
} as const

export function labCardStyles(
  pins: readonly string[],
  grow: boolean,
  dark = false
): GraphStyleRules {
  return {
    nodes: [
      {
        id: 'lab-card-settings',
        appearance: (node) => ({
          node: {
            ...(dark ? { fill: '#79c8a6', stroke: '#e6e6dd' } : {}),
            ...(pins.includes(node.key)
              ? { stroke: dark ? '#ffae93' : '#a62f19', strokeWidth: 4 }
              : {}),
            ...(grow && node.key === 'cache' ? { radius: 59 } : {})
          },
          label: dark ? { fill: '#f4f4f1', backgroundFill: '#11110f' } : {}
        })
      }
    ]
  }
}
