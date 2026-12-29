import type { GraphId, Point } from '@graphspotlight/core'
import type {
  GraphItemAnchor,
  LabelHit,
  PickResult,
  ScreenPoint,
  ViewportState
} from '@graphspotlight/renderer'
import { validateFiniteNumber, validatePoint } from './state-utils.js'

export type GraphClickEvent<NodeData = unknown, EdgeData = unknown> =
  NodeClickEvent<NodeData> | EdgeClickEvent<EdgeData> | CanvasClickEvent

export type GraphContextMenuEvent<NodeData = unknown, EdgeData = unknown> =
  | NodeContextMenuEvent<NodeData>
  | EdgeContextMenuEvent<EdgeData>
  | CanvasContextMenuEvent

export type GraphTooltipEvent<NodeData = unknown, EdgeData = unknown> =
  NodeTooltipEvent<NodeData> | EdgeTooltipEvent<EdgeData> | CanvasTooltipEvent

export type ContextMenuTrigger = 'pointer' | 'keyboard' | 'programmatic'

export type TooltipTrigger = 'hover' | 'focus' | 'click' | 'programmatic'

export interface ClickEventBase {
  readonly label?: LabelHit
  readonly screenPoint: ScreenPoint
  readonly worldPoint: Point
  readonly viewport: ViewportState
}

export interface ContextMenuOptions {
  readonly anchor?: GraphItemAnchor
  readonly trigger?: ContextMenuTrigger
}

export interface ContextMenuEventBase extends ClickEventBase {
  readonly anchor?: GraphItemAnchor
  readonly trigger: ContextMenuTrigger
}

export interface TooltipOptions {
  readonly anchor?: GraphItemAnchor
  readonly trigger?: TooltipTrigger
  readonly showDelayMs?: number
  readonly hideDelayMs?: number
}

export interface TooltipEventBase extends ClickEventBase {
  readonly anchor?: GraphItemAnchor
  readonly trigger: TooltipTrigger
  readonly showDelayMs: number
  readonly hideDelayMs: number
}

export interface NodeClickEvent<NodeData = unknown> extends ClickEventBase {
  readonly type: 'node:clicked'
  readonly nodeId: GraphId
  readonly node: Extract<PickResult<NodeData>, { type: 'node' }>['node']
}

export interface EdgeClickEvent<EdgeData = unknown> extends ClickEventBase {
  readonly type: 'edge:clicked'
  readonly edgeId: GraphId
  readonly edge: Extract<
    PickResult<unknown, EdgeData>,
    { type: 'edge' }
  >['edge']
}

export interface CanvasClickEvent extends ClickEventBase {
  readonly type: 'canvas:clicked'
}

export interface NodeContextMenuEvent<
  NodeData = unknown
> extends ContextMenuEventBase {
  readonly type: 'node:context-menu'
  readonly nodeId: GraphId
  readonly node: Extract<PickResult<NodeData>, { type: 'node' }>['node']
}

export interface EdgeContextMenuEvent<
  EdgeData = unknown
> extends ContextMenuEventBase {
  readonly type: 'edge:context-menu'
  readonly edgeId: GraphId
  readonly edge: Extract<
    PickResult<unknown, EdgeData>,
    { type: 'edge' }
  >['edge']
}

export interface CanvasContextMenuEvent extends ContextMenuEventBase {
  readonly type: 'canvas:context-menu'
}

export interface NodeTooltipEvent<NodeData = unknown> extends TooltipEventBase {
  readonly type: 'node:tooltip'
  readonly nodeId: GraphId
  readonly node: Extract<PickResult<NodeData>, { type: 'node' }>['node']
}

export interface EdgeTooltipEvent<EdgeData = unknown> extends TooltipEventBase {
  readonly type: 'edge:tooltip'
  readonly edgeId: GraphId
  readonly edge: Extract<
    PickResult<unknown, EdgeData>,
    { type: 'edge' }
  >['edge']
}

export interface CanvasTooltipEvent extends TooltipEventBase {
  readonly type: 'canvas:tooltip'
}

/**
 * Whether the pointer moved no farther than `threshold` CSS pixels (4 by
 * default), so that a press still counts as a click.
 */
export function isClickWithinDragThreshold(
  startPoint: ScreenPoint,
  endPoint: ScreenPoint,
  threshold = 4
): boolean {
  validatePoint(startPoint, 'Click start point')
  validatePoint(endPoint, 'Click end point')
  validateFiniteNumber(threshold, 'Click drag threshold')

  if (threshold < 0) {
    throw new Error('Click drag threshold must be greater than or equal to 0.')
  }

  return (
    Math.hypot(endPoint.x - startPoint.x, endPoint.y - startPoint.y) <=
    threshold
  )
}

/**
 * Turns a pick result into a click event for a node or an edge. Returns null
 * for a miss.
 */
export function clickEventFromPick<NodeData = unknown, EdgeData = unknown>(
  pick: PickResult<NodeData, EdgeData> | null | undefined,
  viewport: ViewportState
): GraphClickEvent<NodeData, EdgeData> | null {
  return eventFromPick(pick, 'clicked', { viewport }) as GraphClickEvent<
    NodeData,
    EdgeData
  > | null
}

/**
 * Turns a pick result into a context menu event for a node or an edge. Returns
 * null for a miss.
 */
export function contextMenuEventFromPick<
  NodeData = unknown,
  EdgeData = unknown
>(
  pick: PickResult<NodeData, EdgeData> | null | undefined,
  viewport: ViewportState,
  options: ContextMenuOptions = {}
): GraphContextMenuEvent<NodeData, EdgeData> | null {
  return eventFromPick(
    pick,
    'context-menu',
    { viewport, trigger: options.trigger ?? 'pointer' },
    options.anchor
  ) as GraphContextMenuEvent<NodeData, EdgeData> | null
}

/**
 * Turns a pick result into a tooltip event with its show and hide delays.
 * Returns null for a miss.
 */
export function tooltipEventFromPick<NodeData = unknown, EdgeData = unknown>(
  pick: PickResult<NodeData, EdgeData> | null | undefined,
  viewport: ViewportState,
  options: TooltipOptions = {}
): GraphTooltipEvent<NodeData, EdgeData> | null {
  if (!pick || pick.type === 'miss') {
    return null
  }

  return eventFromPick(
    pick,
    'tooltip',
    {
      viewport,
      trigger: options.trigger ?? 'hover',
      showDelayMs: resolveTooltipDelay(
        options.showDelayMs,
        'Tooltip show delay'
      ),
      hideDelayMs: resolveTooltipDelay(
        options.hideDelayMs,
        'Tooltip hide delay'
      )
    },
    options.anchor
  ) as GraphTooltipEvent<NodeData, EdgeData> | null
}

/** The part that click, context menu and tooltip events have in common. */
function eventFromPick(
  pick: PickResult | null | undefined,
  name: string,
  details: object,
  anchor?: GraphItemAnchor
): object | null {
  if (!pick || pick.type === 'miss') {
    return null
  }

  const { type, screenPoint, worldPoint } = pick

  return Object.freeze({
    type: `${type}:${name}`,
    ...(type === 'node' ? { nodeId: pick.nodeId, node: pick.node } : {}),
    ...(type === 'edge' ? { edgeId: pick.edgeId, edge: pick.edge } : {}),
    ...(type !== 'canvas' && pick.label ? { label: pick.label } : {}),
    ...(anchor?.type === type ? { anchor } : {}),
    screenPoint,
    worldPoint,
    ...details
  })
}

function resolveTooltipDelay(value: number | undefined, label: string): number {
  const delay = value ?? 0
  validateFiniteNumber(delay, label)

  if (delay < 0) {
    throw new Error(`${label} must be greater than or equal to 0.`)
  }

  return delay
}
