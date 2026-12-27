import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import type { GraphId, NeighborDirection } from '@graphspotlight/core'
import {
  createGraphInputModes,
  createGraphRegionOverlay,
  createSelectionState,
  expandSelection,
  GRAPH_INPUT_MODES,
  type GraphInputModeKeys,
  type GraphRegionOverlay
} from '@graphspotlight/interactions'
import { Graph, type GraphRef } from '@graphspotlight/react'
import {
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  type ScreenPoint
} from '@graphspotlight/renderer'

const size = { width: 130, height: 60 }
const notes = [
  ['Idea', -190, -60],
  ['Sketch', -20, -80],
  ['Budget', 10, -55],
  ['Dates', 40, -30],
  ['Build', 200, -60],
  ['Launch', 200, 90],
  ['Risks', -190, 90]
] as const
const board = {
  nodes: notes.map(([id, x, y]) => ({
    id,
    label: id,
    position: { x, y },
    attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: size }
  })),
  edges: [
    { source: 'Idea', target: 'Sketch' },
    { source: 'Idea', target: 'Risks' },
    { source: 'Dates', target: 'Build' },
    { source: 'Build', target: 'Launch' }
  ]
}

const tools = {
  ...GRAPH_INPUT_MODES,
  // Your own tool: people can look and select, but move nothing.
  look: { drag: false }
}
type Tool = keyof typeof tools
const keys: GraphInputModeKeys<Tool> = {
  press: { v: 'select', h: 'hand', l: 'look' },
  // Hold the space bar to move the board for a moment.
  hold: { Space: 'hand' }
}

export function Pinboard() {
  const graph = useRef<GraphRef>(null)
  const area = useRef<HTMLDivElement>(null)
  const overlay = useRef<GraphRegionOverlay>()
  const letGo = useRef<() => void>()
  const modes = useMemo(
    () =>
      createGraphInputModes<Tool>({
        modes: tools,
        initial: 'select',
        base: { selectBehind: true }
      }),
    []
  )
  const [tool, setTool] = useState(modes.getMode())
  const [selected, setSelected] = useState<readonly GraphId[]>([])
  const [direction, setDirection] = useState<NeighborDirection>('both')
  const [pile, setPile] = useState<readonly GraphId[]>([])

  useEffect(() => {
    const element = area.current!
    modes.onChange(setTool)
    modes.bindKeys(element, keys)
    const rectangle = createGraphRegionOverlay(element)
    overlay.current = rectangle
    return () => {
      rectangle.dispose()
      modes.dispose()
    }
  }, [modes])

  function selectNeighbors() {
    const engine = graph.current?.getEngine()
    if (!engine) return
    const { state } = expandSelection(
      engine.viewSnapshot(),
      createSelectionState(graph.current?.getSelection()),
      { direction }
    )
    graph.current?.setSelection(state)
  }

  /** For a finger, which has no Alt key: everything under it as a list. */
  function listPile(point: ScreenPoint) {
    const items = graph.current?.getEngine()?.pickAll(point) ?? []
    setPile(
      items.flatMap((item) => (item.type === 'node' ? [item.nodeId] : []))
    )
  }

  return (
    <>
      <div role="group" aria-label="Tools">
        {(['select', 'hand', 'look'] as const).map((name) => (
          <Fragment key={name}>
            <button
              type="button"
              aria-pressed={tool === name}
              onClick={() => modes.setMode(name)}
            >
              {name}
            </button>{' '}
          </Fragment>
        ))}
        {/* For a tablet without keys: one hand here, the other on the board. */}
        <button
          type="button"
          style={{ touchAction: 'none' }}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId)
            letGo.current = modes.hold('hand')
          }}
          onLostPointerCapture={() => letGo.current?.()}
        >
          Hold to move
        </button>{' '}
        <button type="button" onClick={selectNeighbors}>
          Select neighbors
        </button>{' '}
        <label>
          Follow{' '}
          <select
            value={direction}
            onChange={(event) =>
              setDirection(event.target.value as NeighborDirection)
            }
          >
            <option value="both">all links</option>
            <option value="out">outgoing links</option>
            <option value="in">incoming links</option>
          </select>
        </label>
      </div>
      <div
        ref={area}
        style={{
          position: 'relative',
          height: 380,
          cursor: tool === 'hand' ? 'grab' : 'default'
        }}
      >
        <Graph
          ref={graph}
          graph={board}
          interactive={modes.policy()}
          onRegionChange={(event) => overlay.current?.update(event)}
          onSelectionChange={({ selectedNodeIds }) =>
            setSelected(selectedNodeIds)
          }
          onNodeClick={({ screenPoint }) => listPile(screenPoint)}
          onCanvasClick={() => setPile([])}
          theme={{
            backgroundColor: '#ffffff',
            node: { shape: 'rounded-rect', fill: '#fef3c7', stroke: '#b45309' },
            label: { fill: '#451a03' }
          }}
          ariaLabel="Pinboard"
          style={{ width: '100%', height: '100%' }}
        />
      </div>
      <p role="status">
        {selected.length > 0
          ? `Selected: ${selected.join(', ')}`
          : 'Nothing selected'}
      </p>
      {pile.length > 1 && (
        <p>
          At this place:{' '}
          {pile.map((id) => (
            <Fragment key={String(id)}>
              <button
                type="button"
                onClick={() =>
                  graph.current?.setSelection({ selectedNodeIds: [id] })
                }
              >
                {String(id)}
              </button>{' '}
            </Fragment>
          ))}
        </p>
      )}
    </>
  )
}
