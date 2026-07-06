import { createGraphEngine } from '@graphora/engine'
import {
  applyNodeDragPosition,
  clearSelection,
  clickEventFromPick,
  contextMenuEventFromPick,
  createHoverState,
  createSelectionState,
  DEFAULT_NODE_DRAG_STATE,
  dragToInteractionRenderState,
  endNodeDrag,
  isClickWithinDragThreshold,
  selectionToInteractionRenderState,
  startNodeDrag,
  tooltipEventFromPick,
  toggleSelection,
  updateHoverFromPick,
  updateNodeDrag,
  type GraphContextMenuEvent,
  type GraphTooltipEvent,
  type HoverState,
  type NodeDragState,
  type SelectionState
} from '@graphora/interactions'
import { createCircularLayout } from '@graphora/layouts'
import {
  CanvasGraphRenderer,
  GRAPHORA_STYLE_ATTRIBUTE,
  createViewport,
  worldToScreen,
  type ScreenPoint
} from '@graphora/renderer'

import './style.css'

const container = document.querySelector<HTMLDivElement>('#graph')
const status = document.querySelector<HTMLSpanElement>('#status')

if (container === null || status === null) {
  throw new Error('Missing interaction example elements.')
}

void main()

async function main(): Promise<void> {
  let hover: HoverState = createHoverState()
  let selection: SelectionState = createSelectionState()
  let drag: NodeDragState = DEFAULT_NODE_DRAG_STATE

  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph: {
      nodes: [
        {
          id: 'plan',
          label: 'Plan',
          attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { fill: '#0ea5e9' } }
        },
        {
          id: 'build',
          label: 'Build',
          attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { fill: '#22c55e' } }
        },
        {
          id: 'verify',
          label: 'Verify',
          attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { fill: '#f97316' } }
        },
        { id: 'ship', label: 'Ship' }
      ],
      edges: [
        { id: 'plan-build', source: 'plan', target: 'build' },
        { id: 'build-verify', source: 'build', target: 'verify' },
        { id: 'verify-ship', source: 'verify', target: 'ship' }
      ]
    },
    renderer,
    layout: createCircularLayout({ radius: 130 }),
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    }),
    theme: {
      backgroundColor: '#f8fafc',
      node: { radius: 22 },
      edge: { strokeWidth: 2 },
      label: { fontSize: 13 }
    },
    interactionStyles: {
      hover: { node: { fill: '#38bdf8' } },
      selection: { node: { stroke: '#7c3aed', strokeWidth: 4 } },
      drag: { node: { opacity: 0.72, stroke: '#ea580c', strokeWidth: 4 } }
    }
  })

  engine.mount(container)
  const contextMenu = createContextMenu()
  const tooltip = createTooltip()
  await engine.runLayout({ fitToView: { padding: 56 } })
  exposeInteractionTestPoint(engine)

  container.addEventListener('pointermove', (event) => {
    const point = screenPointFromEvent(event)

    if (drag.draggingNodeId !== null) {
      hideTooltip()
      drag = updateNodeDrag(drag, {
        pointerId: event.pointerId,
        screenPoint: point,
        viewport: engine.getViewport()
      }).state
      applyNodeDragPosition(engine.store, drag)
      syncInteraction()
      return
    }

    const pick = renderer.pick(point)
    const update = updateHoverFromPick(hover, pick)
    hover = update.state
    showTooltip(
      tooltipEventFromPick(pick, engine.getViewport(), {
        trigger: 'hover',
        showDelayMs: 120,
        hideDelayMs: 80
      })
    )

    if (update.changed) {
      syncInteraction()
    }
  })

  container.addEventListener('pointerleave', () => {
    hover = createHoverState()
    hideTooltip()
    syncInteraction()
  })

  container.addEventListener('pointerdown', (event) => {
    hideContextMenu()
    hideTooltip()

    if (event.button !== 0) {
      return
    }

    const point = screenPointFromEvent(event)
    const pick = renderer.pick(point)

    if (pick?.type !== 'node') {
      return
    }

    drag = startNodeDrag({
      nodeId: pick.nodeId,
      pointerId: event.pointerId,
      screenPoint: point,
      nodePosition: pick.node.position,
      viewport: engine.getViewport()
    }).state
    container.setPointerCapture(event.pointerId)
    syncInteraction()
  })

  container.addEventListener('contextmenu', (event) => {
    event.preventDefault()

    const point = screenPointFromEvent(event)
    const menu = contextMenuEventFromPick(
      renderer.pick(point),
      engine.getViewport(),
      { trigger: 'pointer' }
    )

    if (menu === null) {
      hideContextMenu()
      return
    }

    showContextMenu(menu)
  })

  container.addEventListener('pointerup', (event) => {
    if (event.button !== 0) {
      return
    }

    const point = screenPointFromEvent(event)
    const startPoint = drag.startScreenPoint
    const wasClick =
      startPoint === null || isClickWithinDragThreshold(startPoint, point)
    const pick = renderer.pick(point)
    const click = clickEventFromPick(pick, engine.getViewport())

    drag = endNodeDrag(drag, { pointerId: event.pointerId }).state

    if (wasClick && click?.type === 'node:clicked') {
      selection = toggleSelection(selection, {
        type: 'node',
        nodeId: click.nodeId
      }).state
      status.textContent = `Selected ${String(click.nodeId)}`
    } else if (wasClick && click?.type === 'canvas:clicked') {
      selection = clearSelection(selection).state
      status.textContent = 'Selection cleared'
    } else if (!wasClick) {
      status.textContent = 'Node position updated'
    }

    syncInteraction()
  })

  function syncInteraction(): void {
    engine.setInteractionState({
      ...dragToInteractionRenderState(
        drag,
        selectionToInteractionRenderState(selection)
      ),
      hoveredNodeId: hover.hoveredNodeId,
      hoveredEdgeId: hover.hoveredEdgeId
    })
  }

  function createContextMenu(): HTMLDivElement {
    const element = document.createElement('div')

    element.className = 'context-menu'
    element.hidden = true
    element.setAttribute('role', 'menu')
    element.addEventListener('pointerdown', stopGraphEvent)
    element.addEventListener('pointerup', stopGraphEvent)
    element.addEventListener('click', stopGraphEvent)
    element.addEventListener('contextmenu', stopGraphEvent)
    container.append(element)

    return element
  }

  function createTooltip(): HTMLDivElement {
    const element = document.createElement('div')

    element.className = 'graph-tooltip'
    element.hidden = true
    element.setAttribute('role', 'tooltip')
    container.append(element)

    return element
  }

  function stopGraphEvent(event: Event): void {
    event.stopPropagation()
  }

  function showContextMenu(menu: GraphContextMenuEvent): void {
    contextMenu.replaceChildren(
      menuLabel(menu),
      menuAction('Focus', menu),
      menuAction('Inspect', menu)
    )
    contextMenu.hidden = false
    contextMenu.style.left = `${menu.screenPoint.x}px`
    contextMenu.style.top = `${menu.screenPoint.y}px`
    status.textContent = contextMenuStatus(menu)
  }

  function hideContextMenu(): void {
    contextMenu.hidden = true
  }

  function showTooltip(nextTooltip: GraphTooltipEvent | null): void {
    if (nextTooltip === null || nextTooltip.type === 'canvas:tooltip') {
      hideTooltip()
      return
    }

    tooltip.hidden = false
    tooltip.textContent = tooltipLabel(nextTooltip)
    tooltip.style.left = `${nextTooltip.screenPoint.x}px`
    tooltip.style.top = `${nextTooltip.screenPoint.y}px`
  }

  function hideTooltip(): void {
    tooltip.hidden = true
  }

  function tooltipLabel(nextTooltip: GraphTooltipEvent): string {
    if (nextTooltip.type === 'node:tooltip') {
      return `Tooltip for node ${String(nextTooltip.nodeId)}`
    }

    if (nextTooltip.type === 'edge:tooltip') {
      return `Tooltip for edge ${String(nextTooltip.edgeId)}`
    }

    return 'Tooltip for canvas'
  }

  function menuLabel(menu: GraphContextMenuEvent): HTMLDivElement {
    const label = document.createElement('div')

    label.className = 'context-menu__label'
    label.textContent = contextMenuStatus(menu)

    return label
  }

  function menuAction(
    label: string,
    menu: GraphContextMenuEvent
  ): HTMLButtonElement {
    const button = document.createElement('button')

    button.type = 'button'
    button.setAttribute('role', 'menuitem')
    button.textContent = label
    button.addEventListener('click', () => {
      status.textContent = `${label} ${contextMenuTarget(menu)}`
      hideContextMenu()
    })

    return button
  }

  function contextMenuStatus(menu: GraphContextMenuEvent): string {
    return `Menu for ${contextMenuTarget(menu)}`
  }

  function contextMenuTarget(menu: GraphContextMenuEvent): string {
    if (menu.type === 'node:context-menu') {
      return `node ${String(menu.nodeId)}`
    }

    if (menu.type === 'edge:context-menu') {
      return `edge ${String(menu.edgeId)}`
    }

    return 'canvas'
  }

  function screenPointFromEvent(event: MouseEvent | PointerEvent): ScreenPoint {
    const bounds = container.getBoundingClientRect()

    return {
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top
    }
  }

  function exposeInteractionTestPoint(
    currentEngine: ReturnType<typeof createGraphEngine>
  ): void {
    const planNode = currentEngine
      .snapshot()
      .nodes.find((node) => node.id === 'plan')

    if (planNode?.position !== null && planNode?.position !== undefined) {
      const point = worldToScreen(
        currentEngine.getViewport(),
        planNode.position
      )
      container.dataset.planX = point.x.toFixed(2)
      container.dataset.planY = point.y.toFixed(2)
    }

    container.dataset.ready = 'true'
  }
}
