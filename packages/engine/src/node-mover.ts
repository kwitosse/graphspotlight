import type { GraphNode, Point } from '@graphspotlight/core'
import {
  graphScreenPoint,
  screenToWorld,
  isCardTarget
} from '@graphspotlight/renderer/internal'

import type { GraphEngine } from './graph-engine.js'
import { create, graphSurface } from './graph-items.js'

/** Texts of the button that moves nodes. */
export interface GraphMoveTexts {
  /** Name of the button. Defaults to `Move selection`. */
  readonly move?: string
  /**
   * Announced once the button is pressed. Defaults to `Click the new place, or
   * use the arrow keys. Escape stops moving.`
   */
  readonly moveHint?: string
  /**
   * Announced after an arrow key. `offset` is the whole distance in graph units.
   * Positive `x` is right and positive `y` is down.
   */
  readonly moved?: (offset: Point) => string
}

export interface NodeMover {
  /** True when a selected node can move. */
  canMove(): boolean
  isActive(): boolean
  toggle(): void
  dispose(): void
}

const CLICK_PX = 5
const STEP_PX = 10
const STATUS_STYLE =
  'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;pointer-events:none'
const ARROWS: Readonly<Record<string, Point>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 }
}

type PlacedNode = GraphNode & { readonly position: Point }

function movedText({ x, y }: Point): string {
  const parts = [
    x && `${Math.abs(x)} ${x > 0 ? 'right' : 'left'}`,
    y && `${Math.abs(y)} ${y > 0 ? 'down' : 'up'}`
  ].filter(Boolean)
  return parts.length > 0
    ? `Moved ${parts.join(', ')}`
    : 'Back at the first place'
}

/**
 * Moves the selected nodes without dragging: `toggle` starts it, and the next
 * click on the graph is their new place. Several nodes keep their arrangement.
 * Panning and zooming still work until then. Arrow keys move in small steps
 * while `button` has the focus.
 *
 * @internal
 */
export function createNodeMover<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  button: HTMLElement,
  texts: () => GraphMoveTexts | undefined,
  onActiveChange: () => void
): NodeMover {
  const document = button.ownerDocument
  let listeners: AbortController | null = null
  let restoreCursors: (() => void) | undefined
  // In the page before it speaks, or screen readers miss the first text.
  const status = create(document, 'div', STATUS_STYLE)
  status.setAttribute('role', 'status')
  button.after(status)
  let press: {
    readonly id: number
    readonly x: number
    readonly y: number
  } | null = null
  let offset: Point = { x: 0, y: 0 }

  function movable(): readonly PlacedNode[] {
    const ids = engine.getInteractionState().selectedNodeIds
    if (ids.length === 0) return []
    const visible = new Set(engine.viewSnapshot().nodes.map(({ key }) => key))
    return ids.flatMap((id) => {
      // A closed group is in view, but it has no position of its own.
      const node = engine.store.getNode(id)
      return node?.position && engine.canDragNode(id) && visible.has(node.key)
        ? [node as PlacedNode]
        : []
    })
  }
  let checked: readonly unknown[] = []
  let isMovable = false
  /** Runs after every frame, so an unchanged graph must cost nothing. */
  function canMove(): boolean {
    const now = [
      engine.viewSnapshot().nodes,
      engine.getInteractionState().selectedNodeIds,
      engine['state'].simulation
    ]
    if (now.some((value, index) => value !== checked[index]))
      isMovable = movable().length > 0
    checked = now
    return isMovable
  }

  function moveBy({ x, y }: Point): void {
    const nodes = movable()
    const updates = nodes.map(({ id, position }) => ({
      id,
      position: { x: position.x + x, y: position.y + y }
    }))
    // A running simulation owns the positions and takes them one by one.
    if (updates.length === 1 || engine['state'].simulation)
      for (const { id, position } of updates)
        engine.updateNodePosition(id, position)
    else engine.store.updateNodePositions(updates)
    if (updates.length === 0) return
    engine.reportMove(nodes.map(({ id, position }) => ({ id, position })))
    engine.nodesMoved(updates.map(({ id }) => id))
  }

  function placeAt(surface: HTMLElement, event: PointerEvent): void {
    const { x, y } = screenToWorld(
      engine.getViewport(),
      graphScreenPoint(surface, event)
    )
    const nodes = movable().map(({ position }) => position)
    const middle = (values: readonly number[]) =>
      (values.reduce((a, b) => Math.min(a, b)) +
        values.reduce((a, b) => Math.max(a, b))) /
      2
    if (nodes.length > 0)
      moveBy({
        x: x - middle(nodes.map((node) => node.x)),
        y: y - middle(nodes.map((node) => node.y))
      })
    stop()
  }

  function start(surface: HTMLElement): void {
    listeners = new AbortController()
    const { signal } = listeners
    const capture = { capture: true, signal }
    const drawings = Array.from(
      surface.querySelectorAll<HTMLElement>(
        ':scope > canvas, :scope > [data-graphora-renderer]'
      )
    )
    const isDrawing = (target: EventTarget | null) =>
      target === surface ||
      isCardTarget(surface, target as Element) ||
      drawings.some((drawing) => drawing.contains(target as Node))
    const cursors = drawings.map(({ style }) => style.cursor)
    for (const { style } of drawings) style.cursor = 'crosshair'
    restoreCursors = () =>
      drawings.forEach(({ style }, index) => {
        style.cursor = cursors[index]!
      })
    offset = { x: 0, y: 0 }
    press = null
    surface.addEventListener(
      'pointerdown',
      (event) => {
        // A second finger zooms.
        press =
          event.isPrimary && event.button === 0 && isDrawing(event.target)
            ? { id: event.pointerId, x: event.clientX, y: event.clientY }
            : null
      },
      capture
    )
    surface.addEventListener(
      'pointercancel',
      () => {
        press = null
      },
      capture
    )
    surface.addEventListener(
      'pointerup',
      (event) => {
        const { clientX, clientY, pointerId } = event
        if (press?.id !== pointerId) return
        const moved = Math.hypot(clientX - press.x, clientY - press.y)
        press = null
        if (moved > CLICK_PX) return
        // The graph began a click at the press, which must not select anything.
        event.stopImmediatePropagation()
        surface.dispatchEvent(
          new document.defaultView!.PointerEvent('pointercancel', {
            pointerId,
            pointerType: event.pointerType,
            isPrimary: true,
            bubbles: true
          })
        )
        placeAt(surface, event)
      },
      capture
    )
    document.addEventListener(
      'keydown',
      (event) => {
        if (event.key !== 'Escape' || event.isComposing) return
        event.preventDefault()
        event.stopPropagation()
        stop()
      },
      capture
    )
    button.addEventListener(
      'keydown',
      (event) => {
        const direction = ARROWS[event.key]
        if (!direction || event.altKey || event.ctrlKey || event.metaKey) return
        event.preventDefault()
        event.stopPropagation()
        const step = Math.max(
          1,
          Math.round(STEP_PX / engine.getViewport().zoom)
        )
        const by = { x: direction.x * step, y: direction.y * step }
        moveBy(by)
        offset = { x: offset.x + by.x, y: offset.y + by.y }
        status.textContent = (texts()?.moved ?? movedText)(offset)
      },
      { signal }
    )
    const stopRender = engine.onLifecycle('render:after', () => {
      if (!canMove()) stop()
    })
    const stopDestroy = engine.onLifecycle('engine:destroyed', stop)
    signal.addEventListener('abort', () => {
      stopRender()
      stopDestroy()
    })
    status.textContent =
      texts()?.moveHint ??
      'Click the new place, or use the arrow keys. Escape stops moving.'
    onActiveChange()
  }

  function stop(): void {
    if (!listeners) return
    listeners.abort()
    listeners = null
    restoreCursors?.()
    status.textContent = ''
    onActiveChange()
  }

  return {
    canMove,
    isActive: () => listeners !== null,
    toggle() {
      if (listeners) return stop()
      const surface = graphSurface(engine)
      if (surface && canMove()) start(surface)
    },
    dispose() {
      onActiveChange = () => {}
      stop()
      status.remove()
    }
  }
}
