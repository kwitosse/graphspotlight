import React from 'react'
import {
  Graph,
  type GraphContextMenuEvent,
  type GraphRef
} from '@graphspotlight/react'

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
  const [menu, setMenu] = React.useState<GraphContextMenuEvent | null>(null)
  const [inspected, setInspected] = React.useState('')
  const [selectionChanges, setSelectionChanges] = React.useState(0)
  const [drags, setDrags] = React.useState(0)
  const surface = () =>
    host.current?.querySelector<HTMLElement>(
      '[aria-label="Context action graph"]'
    )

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
        data-selection-changes={selectionChanges}
        data-drags={drags}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && menu) {
            event.preventDefault()
            close()
          }
        }}
      >
        <Graph
          ref={graphRef}
          graph={graph}
          style={{ height: 330 }}
          ariaLabel="Context action graph"
          onContextMenu={(event) => {
            event.nativeEvent.preventDefault()
            setMenu(event)
          }}
          onSelectionChange={() =>
            setSelectionChanges((changes) => changes + 1)
          }
          onNodeDragLifecycle={(event) => {
            if (event.phase === 'started') setDrags((count) => count + 1)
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
              onMouseDown={(event) => event.preventDefault()}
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
