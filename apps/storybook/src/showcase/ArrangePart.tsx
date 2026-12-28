import { useMemo, useRef, useState } from 'react'
import {
  createEditCommands,
  createEditHistory,
  type EditCommands
} from '@graphspotlight/editing'
import type { GraphEngine } from '@graphspotlight/engine'
import {
  createCircularLayout,
  createGridLayout,
  createHierarchicalLayout
} from '@graphspotlight/layouts'
import { Graph, type GraphId } from '@graphspotlight/react'
import { useLook } from './look'

/** The staff is in order. The players are still in a heap. */
const places = {
  Chair: [-330, -150],
  Treasurer: [-420, 0],
  Coach: [-240, 0],
  Kit: [-240, 150],
  Ana: [-20, -40],
  Ben: [30, 10],
  Cleo: [-40, 40],
  Dan: [70, -50],
  Eli: [20, 70],
  Finn: [90, 50],
  Gia: [50, -90],
  Physio: [330, -80],
  Doctor: [330, 80]
} as const
const players = ['Ana', 'Ben', 'Cleo', 'Dan', 'Eli', 'Finn', 'Gia']
const links = [
  'Chair, Coach, Kit',
  'Chair, Treasurer',
  'Coach, Ana, Ben, Dan',
  'Ana, Cleo, Eli',
  'Ben, Finn',
  'Ana, Gia, Physio, Doctor'
]
const graph = {
  nodes: Object.entries(places).map(([id, [x, y]]) => ({
    id,
    label: id,
    position: { x, y }
  })),
  edges: links.flatMap((link) => {
    const names = link.split(', ')
    return names.slice(1).map((target, index) => ({
      id: names[index] + ' to ' + target,
      source: names[index],
      target
    }))
  })
}

const layouts = {
  Circle: createCircularLayout(),
  Grid: createGridLayout({ cellWidth: 80, cellHeight: 95 }),
  Layers: createHierarchicalLayout()
}
const interactive = {
  regionSelection: { shape: 'polygon', activation: 'background' }
} as const

export function ArrangePart() {
  const look = useLook()
  const engine = useRef<GraphEngine | null>(null)
  const commands = useRef<EditCommands | null>(null)
  const [selected, setSelected] = useState<readonly GraphId[]>(players)
  const [message, setMessage] = useState('')
  const selection = useMemo(() => ({ selectedNodeIds: selected }), [selected])

  async function arrange(name: keyof typeof layouts) {
    // Only the selected nodes move. All others stay exactly where they are.
    await engine.current!.startLayout(layouts[name], {
      nodeIds: selected,
      animate: true
    }).finished
    setMessage(`${name}: ${selected.length} people arranged, the rest stayed.`)
  }

  return (
    <>
      <div
        className="toolbar"
        role="toolbar"
        aria-label="Arrange the selection"
      >
        {(Object.keys(layouts) as (keyof typeof layouts)[]).map((name) => (
          <button
            key={name}
            type="button"
            disabled={selected.length < 2}
            onClick={() => void arrange(name)}
          >
            {name}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            if (commands.current?.run('undo').ok) setMessage('One step back.')
          }}
        >
          Undo
        </button>
      </div>
      <Graph
        className="surface"
        style={{ cursor: 'crosshair' }}
        ariaLabel="People in a sports club"
        graph={graph}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        interactive={interactive}
        selection={selection}
        onSelectionChange={(next) => {
          setSelected(next.selectedNodeIds)
          setMessage('')
        }}
        onReady={(ready) => {
          engine.current = ready.getEngine()!
          commands.current?.dispose()
          commands.current = createEditCommands(engine.current, {
            history: createEditHistory(engine.current.store)
          })
        }}
        fitToViewOnLayout={{ padding: 48, extent: 'rendered' }}
      />
      <p className="status" role="status">
        {message ||
          (selected.length < 2
            ? 'Draw around at least two people.'
            : `${selected.length} people selected. Choose how to arrange them.`)}
      </p>
    </>
  )
}
