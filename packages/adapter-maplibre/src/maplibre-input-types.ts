import type { GraphId, GraphNode, GraphEdge } from '@graphspotlight/core'
import type { GraphExtensionHandle } from '@graphspotlight/engine'
import type {
  FocusTarget,
  HoverTarget,
  SelectionState,
  GraphResultListState
} from '@graphspotlight/interactions'
import type {
  LabelHit,
  ScreenPoint,
  ViewportState
} from '@graphspotlight/renderer'
import type { GeoPickResult } from './maplibre-types.js'
import type { GeoCluster } from './maplibre-cluster.js'

export type GeoInputTarget = Exclude<FocusTarget, null>
export interface GeoPointerEvent<N = unknown, E = unknown> {
  readonly label?: LabelHit
  readonly screenPoint: ScreenPoint
  /** Geographic presentation CSS coordinates, never canonical topology or lng/lat. */
  readonly worldPoint: ScreenPoint
  readonly viewport: ViewportState
  readonly nativeEvent: MouseEvent
  readonly geo?: GeoPickResult<N, E>
}
export interface GeoInputCallbacks<N = unknown, E = unknown> {
  readonly onNodeClick?: (
    event: GeoPointerEvent<N, E> & {
      readonly nodeId: GraphId
      readonly data: N | undefined
    }
  ) => void
  readonly onEdgeClick?: (
    event: GeoPointerEvent<N, E> & {
      readonly edgeId: GraphId
      readonly data: E | undefined
    }
  ) => void
  readonly onCanvasClick?: (event: GeoPointerEvent<N, E>) => void
  /** Replaces the default fit-to-members action for presentation clusters. */
  readonly onClusterClick?: (
    event: GeoPointerEvent<N, E> & { readonly cluster: GeoCluster }
  ) => void
  readonly onSelectionChange?: (selection: SelectionState) => void
  readonly onHoverChange?: (target: HoverTarget) => void
  readonly onFocusChange?: (target: FocusTarget) => void
  readonly onActivate?: (
    target: GeoInputTarget,
    origin: 'pointer' | 'companion' | 'programmatic'
  ) => void
  readonly onError?: (error: Error) => void
}
export interface GeoInputOptions<N = unknown, E = unknown> {
  /** App-owned pass-through host, outside the native map canvas ancestry. */
  readonly surface: HTMLElement
  readonly callbacks?: () => GeoInputCallbacks<N, E>
  /** Presence means controlled proposal-only selection. */
  readonly selection?: () => SelectionState
}
export interface GeoInputResultOptions<N = unknown, E = unknown> {
  readonly query?: string
  readonly nodeText?: (node: GraphNode<N>) => string
  readonly edgeText?: (edge: GraphEdge<E>) => string
  readonly maxCandidates?: number
  readonly maxRows?: number
  readonly maxQueryUnits?: number
  readonly maxLabelUnits?: number
  readonly maxTextUnits?: number
}
export interface GeoInputHandle<
  N = unknown,
  E = unknown
> extends GraphExtensionHandle {
  activate(
    target: GeoInputTarget,
    options?: {
      readonly selection?: 'replace' | 'toggle' | 'preserve'
      readonly origin?: 'companion' | 'programmatic'
    }
  ): void
  focus(target: FocusTarget): void
  /** Bounded source-aware model for the existing semantic result presenter. */
  getResults(options?: GeoInputResultOptions<N, E>): GraphResultListState
}
