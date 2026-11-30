import React from 'react'
import {
  contextMenuEventFromPick,
  isGraphInputTarget,
  type ContextMenuTrigger,
  type GraphContextMenuEvent
} from '@graphspotlight/interactions'
import { Graph, type GraphRef } from '@graphspotlight/react'
import {
  worldToScreen,
  type ScreenPoint,
  type WorldPoint
} from '@graphspotlight/renderer'

const graph = {
  nodes: [
    { id: 'source', label: 'Source', position: { x: -95, y: 0 } },
    { id: 'target', label: 'Target', position: { x: 95, y: 0 } }
  ],
  edges: [{ id: 'link', source: 'source', target: 'target' }]
}

function describe(target: GraphContextMenuEvent) {
  if (target.type === 'node:context-menu') return `Node ${target.nodeId}`
  if (target.type === 'edge:context-menu') return `Edge ${target.edgeId}`
  return 'Canvas'
}

export function ContextMenuExample() {
  const graphRef = React.useRef<GraphRef>(null)
  const host = React.useRef<HTMLDivElement>(null)
  const action = React.useRef<HTMLButtonElement>(null)
  const selectedPoint = React.useRef<WorldPoint | null>(null)
  const [menu, setMenu] = React.useState<GraphContextMenuEvent | null>(null)
  const [inspected, setInspected] = React.useState('')
  const surface = () => host.current?.querySelector<HTMLElement>('[role=img]')

  function openAt(point: Readonly<ScreenPoint>, trigger: ContextMenuTrigger) {
    const engine = graphRef.current?.getEngine()
    if (!engine) return false
    const event = contextMenuEventFromPick(
      engine.pick(point),
      engine.getViewport(),
      { trigger }
    )
    if (!event) return false
    setMenu(event)
    return true
  }

  React.useEffect(() => {
    if (menu) action.current?.focus()
  }, [menu])

  const close = () => {
    setMenu(null)
    surface()?.focus()
  }

  return (
    <main>
      <h1>Graph context actions</h1>
      <p>
        Right-click a node, a link, or the graph background. For keyboard
        actions, focus the graph and press Shift+F10.
      </p>
      <button
        type="button"
        onClick={() => {
          graphRef.current?.setViewport({ zoom: 1.5, center: { x: 18, y: 11 } })
        }}
      >
        Change camera
      </button>
      <div
        ref={host}
        className="graph menu-host"
        onContextMenu={(event) => {
          const element = surface()
          if (!element || !isGraphInputTarget(element, event.target)) return
          const bounds = element.getBoundingClientRect()
          if (
            openAt(
              { x: event.clientX - bounds.left, y: event.clientY - bounds.top },
              'pointer'
            )
          )
            event.preventDefault()
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && menu) {
            event.preventDefault()
            close()
          } else if (
            event.target === surface() &&
            (event.key === 'ContextMenu' ||
              (event.shiftKey && event.key === 'F10'))
          ) {
            const viewport = graphRef.current?.getViewport()
            if (!viewport) return
            const point = selectedPoint.current
              ? worldToScreen(viewport, selectedPoint.current)
              : { x: 16, y: 16 }
            if (
              openAt(point, 'keyboard') ||
              openAt({ x: 16, y: 16 }, 'keyboard')
            )
              event.preventDefault()
          }
        }}
      >
        <Graph
          ref={graphRef}
          graph={graph}
          style={{ height: 330 }}
          ariaLabel="Context action graph"
          onNodeClick={(event) => {
            selectedPoint.current = event.worldPoint
          }}
          onEdgeClick={(event) => {
            selectedPoint.current = event.worldPoint
          }}
          onCanvasClick={() => {
            selectedPoint.current = null
          }}
        />
        {menu && (
          <div
            role="group"
            aria-label="Graph actions"
            className="context-actions"
            style={{
              left: Math.max(
                0,
                Math.min(menu.screenPoint.x, menu.viewport.width - 170)
              ),
              top: Math.max(
                0,
                Math.min(menu.screenPoint.y, menu.viewport.height - 85)
              )
            }}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget))
                setMenu(null)
            }}
          >
            <span>{describe(menu)}</span>
            <button
              type="button"
              ref={action}
              onClick={() => {
                setInspected(`${describe(menu)} (${menu.trigger})`)
                close()
              }}
            >
              Inspect target
            </button>
          </div>
        )}
      </div>
      <p role="status">{inspected}</p>
    </main>
  )
}
