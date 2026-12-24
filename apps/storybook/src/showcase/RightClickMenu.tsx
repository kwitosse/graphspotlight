import { useEffect, useMemo, useRef, useState } from 'react'
import { Graph, type GraphId, type GraphRef } from '@graphspotlight/react'
import { worldToScreen } from '@graphspotlight/renderer'
import { useLook } from './look'

const devices = {
  Router: [0, 0],
  Laptop: [-190, -110],
  Phone: [-240, 20],
  Tablet: [-150, 130],
  Switch: [180, 20],
  Printer: [310, -90],
  'Desktop PC': [350, 50],
  'Media server': [240, 150],
  Television: [60, 160],
  Doorbell: [40, -150],
  Thermostat: [170, -130]
} as const
const links =
  'Router-Laptop, Router-Phone, Router-Tablet, Router-Switch, Router-Doorbell, Router-Thermostat, Switch-Printer, Switch-Desktop PC, Switch-Media server, Media server-Television, Laptop-Phone'
/** Use the height of a phone and the width of a desktop. */
const [wide, tall] = innerWidth < 600 ? [0.55, 1.4] : [1, 1]
const home = {
  nodes: Object.entries(devices).map(([id, [x, y]]) => ({
    id,
    label: id,
    position: { x: x * wide, y: y * tall }
  })),
  edges: links.split(', ').map((id) => {
    const [source, target] = id.split('-')
    return { id, source, target, directed: false }
  })
}
type Menu = { id: GraphId; x: number; y: number }

export function RightClickMenu() {
  const look = useLook()
  const [view, setView] = useState<GraphRef | null>(null)
  const [graph, setGraph] = useState(home)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [marked, setMarked] = useState<GraphId | null>(null)
  const list = useRef<HTMLDivElement>(null)

  const highlight = useMemo(() => {
    const edges = graph.edges.filter(
      ({ source, target }) => source === marked || target === marked
    )
    return {
      highlightedNodeIds: edges.flatMap(({ source, target }) => [
        source,
        target
      ]),
      highlightedEdgeIds: edges.map(({ id }) => id)
    }
  }, [graph, marked])

  const actions = {
    'Show connections': (id: GraphId) => setMarked(id),
    'Move to center': (id: GraphId) =>
      view?.centerOnNode(id, { durationMs: 500 }),
    Remove: (id: GraphId) =>
      setGraph(({ nodes, edges }) => ({
        nodes: nodes.filter((node) => node.id !== id),
        edges: edges.filter(
          ({ source, target }) => source !== id && target !== id
        )
      }))
  }

  /** Begin with an open menu. Your app does not need this. */
  function start(api: GraphRef) {
    setView(api)
    const { x, y } = worldToScreen(api.getViewport()!, home.nodes[1].position)
    setMenu({ id: home.nodes[1].id, x, y })
  }
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(null)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [])

  return (
    <div
      style={{ position: 'relative' }}
      onPointerDown={(event) => {
        if (!list.current?.contains(event.target as Node)) setMenu(null)
      }}
    >
      <Graph
        className="surface"
        ariaLabel="Devices in a home network"
        graph={graph}
        graphUpdatePolicy="preserve"
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        highlight={highlight}
        onReady={start}
        onCanvasClick={() => setMarked(null)}
        onContextMenu={(event) => {
          event.nativeEvent.preventDefault()
          if (event.type === 'node:context-menu')
            setMenu({ id: event.nodeId, ...event.screenPoint })
        }}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
      />
      {menu && (
        <div
          ref={list}
          role="menu"
          aria-label={String(menu.id)}
          style={{
            position: 'absolute',
            left: `min(${menu.x + 8}px, 100% - 12rem)`,
            top: `min(${menu.y + 8}px, 100% - 10rem)`,
            display: 'grid',
            width: '11.5rem',
            padding: 6,
            border: '1px solid var(--product-line)',
            borderRadius: 10,
            background: 'var(--product-surface)',
            boxShadow: '0 10px 30px rgb(16 25 50 / 22%)'
          }}
        >
          <strong style={{ padding: '0.3rem 0.75rem' }}>{menu.id}</strong>
          {Object.entries(actions).map(([name, run]) => (
            <button
              key={name}
              type="button"
              role="menuitem"
              style={{ border: 0, textAlign: 'start' }}
              onClick={() => {
                run(menu.id)
                setMenu(null)
              }}
            >
              {name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
