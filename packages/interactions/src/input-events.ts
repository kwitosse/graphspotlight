import type { GraphId, Point } from '@graphspotlight/core'
import type {
  LabelHit,
  PickResult,
  ScreenPoint,
  ViewportState,
  WorldPoint
} from '@graphspotlight/renderer'
import { screenToWorld } from '@graphspotlight/renderer/internal'

import { hoverTargetFromPick, type HoverTarget } from './hover.js'
import type {
  GraphInputControllerOptions,
  GraphInputDragEvent,
  GraphInputPolicy,
  GraphPointerInput
} from './pointer-controller.js'
import {
  clickEventFromPick,
  type GraphContextMenuEvent
} from './pointer-events.js'

/** What every pointer event of a graph component carries. */
export interface GraphPointerEventBase {
  /** Set when the pointer was on a label. */
  readonly label?: LabelHit
  readonly screenPoint: ScreenPoint
  readonly worldPoint: WorldPoint
  readonly viewport: ViewportState
  readonly nativeEvent: PointerEvent | MouseEvent | WheelEvent
}

/** A click on a node. */
export interface GraphNodeClickEvent<
  N = unknown
> extends GraphPointerEventBase {
  readonly nodeId: GraphId
  readonly data: N | undefined
  /** Set when the node stands for a closed group. */
  readonly groupId?: string
}

/** A click on an edge. */
export interface GraphEdgeClickEvent<
  E = unknown
> extends GraphPointerEventBase {
  readonly edgeId: GraphId
  readonly data: E | undefined
}

/** A click on the empty background. */
export type GraphCanvasClickEvent = GraphPointerEventBase

/** A node that a person drags. */
export interface GraphNodeDragEvent<N = unknown> extends GraphPointerEventBase {
  readonly nodeId: GraphId
  readonly data: N | undefined
  readonly position: Point
  readonly previousPosition: Point | null
  readonly group?: GraphInputDragEvent<N>['group']
  /**
   * Only at the end of a drag that something interrupted, for example `escape`
   * or a second finger. `position` is where the node is now.
   */
  readonly cancelReason?: string
}

/**
 * The start and the end of a drag. Every drag that starts also ends, with
 * `completed` or with `cancelled` and the reason.
 */
export type GraphNodeDragLifecycleEvent<N = unknown> = GraphNodeDragEvent<N> &
  (
    | { readonly phase: 'started' | 'completed' }
    | { readonly phase: 'cancelled'; readonly reason: string }
  )

/** A touch that stays in place on a node, an edge or the background. */
export interface GraphLongPressEvent<
  N = unknown,
  E = unknown
> extends GraphPointerEventBase {
  /** Null on the empty background. */
  readonly target: PickResult<N, E> | null
}

/**
 * A request for a menu on a node, an edge or the background. Call
 * `nativeEvent.preventDefault()` to suppress the menu of the browser.
 */
export type GraphContextMenuRequest<
  N = unknown,
  E = unknown
> = GraphContextMenuEvent<N, E> & {
  readonly nativeEvent: MouseEvent | KeyboardEvent
}

/** Listeners of a graph component. They are read again for every event. */
export interface GraphInputEventListeners<N = unknown, E = unknown> {
  readonly onNodeClick?: (event: GraphNodeClickEvent<N>) => void
  readonly onEdgeClick?: (event: GraphEdgeClickEvent<E>) => void
  readonly onCanvasClick?: (event: GraphCanvasClickEvent) => void
  readonly onHoverChange?: (target: HoverTarget) => void
  readonly onNodeDragStart?: (event: GraphNodeDragEvent<N>) => void
  readonly onNodeDrag?: (event: GraphNodeDragEvent<N>) => void
  readonly onNodeDragEnd?: (event: GraphNodeDragEvent<N>) => void
  readonly onNodeDragLifecycle?: (event: GraphNodeDragLifecycleEvent<N>) => void
}

/** Turns raw input into component events. Spread it into `attachGraphInput`. */
export function createGraphInputEvents<N, E>(
  host: { getViewport(): ViewportState },
  listeners: GraphInputEventListeners<N, E>
): Required<
  Pick<
    GraphInputControllerOptions<N, E>,
    | 'onClick'
    | 'onHoverChange'
    | 'onDragStart'
    | 'onDrag'
    | 'onDragEnd'
    | 'onDragLifecycle'
  >
> {
  const dragEvent = (
    drag: GraphInputDragEvent<N>,
    viewport = host.getViewport()
  ): GraphNodeDragEvent<N> => {
    return {
      screenPoint: drag.input.point,
      worldPoint: screenToWorld(viewport, drag.input.point),
      viewport,
      nativeEvent: drag.input.nativeEvent!,
      nodeId: drag.nodeId,
      data: drag.data,
      position: drag.position,
      previousPosition: drag.previousPosition,
      ...(drag.group ? { group: drag.group } : {}),
      ...(drag.cancelReason === undefined
        ? {}
        : { cancelReason: drag.cancelReason })
    }
  }
  return {
    onClick(pick, input) {
      const click = clickEventFromPick(pick, host.getViewport())
      if (click === null) return
      const { label, screenPoint, worldPoint, viewport } = click
      const base: GraphPointerEventBase = {
        ...(label === undefined ? {} : { label }),
        screenPoint,
        worldPoint,
        viewport,
        nativeEvent: input.nativeEvent!
      }
      if (click.type === 'node:clicked') {
        const { provenance } = pick as {
          provenance?: { kind: string; groupId?: string }
        }
        listeners.onNodeClick?.({
          ...base,
          nodeId: click.nodeId,
          data: click.node.data,
          ...(provenance?.kind === 'group'
            ? { groupId: provenance.groupId }
            : {})
        })
      } else if (click.type === 'edge:clicked')
        listeners.onEdgeClick?.({
          ...base,
          edgeId: click.edgeId,
          data: click.edge.data
        })
      else listeners.onCanvasClick?.(base)
    },
    onHoverChange: (pick) =>
      listeners.onHoverChange?.(hoverTargetFromPick(pick)),
    onDragStart: (drag) => listeners.onNodeDragStart?.(dragEvent(drag)),
    onDrag: (drag) => listeners.onNodeDrag?.(dragEvent(drag)),
    onDragEnd: (drag) => listeners.onNodeDragEnd?.(dragEvent(drag)),
    onDragLifecycle: (drag) =>
      listeners.onNodeDragLifecycle?.({
        ...dragEvent(drag, drag.viewport),
        ...(drag.phase === 'cancelled'
          ? { phase: drag.phase, reason: drag.reason }
          : { phase: drag.phase })
      })
  }
}

/** Turns a long press from the raw input into the event of a component. */
export function createLongPressEvent<N, E>(
  host: { getViewport(): ViewportState },
  target: PickResult<N, E> | null,
  input: GraphPointerInput
): GraphLongPressEvent<N, E> {
  const viewport = host.getViewport()
  return {
    screenPoint: input.point,
    worldPoint: screenToWorld(viewport, input.point),
    viewport,
    nativeEvent: input.nativeEvent!,
    target
  }
}

const NO_INPUT: GraphInputPolicy = Object.freeze({
  hover: false,
  click: false,
  selection: false,
  drag: false,
  pan: false,
  zoom: false,
  touch: false
})

/** `false` turns all input off, and `true` or undefined keeps the defaults. */
export function resolveGraphInputPolicy(
  interactive: boolean | GraphInputPolicy | undefined
): GraphInputPolicy {
  if (interactive === false) return NO_INPUT
  return typeof interactive === 'object' ? interactive : {}
}
