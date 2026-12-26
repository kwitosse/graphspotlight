import {
  getHideMenuItems,
  Graph,
  GraphContextMenu,
  GraphControls,
  GraphHiddenNote,
  type GraphHiddenItems,
  type GraphHiddenNoteProps,
  type GraphItemIds,
  type GraphRef,
  type GraphSelectionState
} from '@graphspotlight/react'
import { useState } from 'react'

// An invented office network.
const devices: Record<string, readonly string[]> = {
  Router: ['Firewall', 'Switch 1', 'Switch 2', 'Switch 3'],
  Firewall: ['Internet'],
  'Switch 1': ['Printer', 'Laptop 1', 'Laptop 2', 'Laptop 3', 'Phone 1'],
  'Switch 2': ['Laptop 4', 'Laptop 5', 'Phone 2', 'Phone 3', 'Camera 1'],
  'Switch 3': ['File server', 'Backup', 'Camera 2', 'Camera 3', 'Door lock']
}
const names = [...new Set(Object.entries(devices).flat(2))]
const graph = {
  nodes: names.map((id) => ({ id, label: id })),
  edges: Object.entries(devices).flatMap(([source, targets]) =>
    targets.map((target) => ({ id: `${source}-${target}`, source, target }))
  )
}
const nothing: GraphSelectionState = {
  selectedNodeIds: [],
  selectedEdgeIds: []
}

export function OfficeNetwork() {
  const [view, setView] = useState<GraphRef | null>(null)
  const [selection, setSelection] = useState(nothing)
  const selected: GraphItemIds = {
    nodeIds: selection.selectedNodeIds,
    edgeIds: selection.selectedEdgeIds
  }
  const count = selected.nodeIds!.length + selected.edgeIds!.length
  return (
    <>
      <Graph
        graph={graph}
        onReady={setView}
        onSelectionChange={setSelection}
        ariaLabel="Office network"
        style={{ width: '100%', height: 560 }}
      >
        <GraphContextMenu
          items={(target, engine) => getHideMenuItems(engine, target)}
        />
        <GraphHiddenNote position="bottom" />
        <GraphControls />
      </Graph>
      <button
        type="button"
        disabled={count === 0}
        onClick={() => view?.getEngine()?.hideItems(selected)}
      >
        Hide the selection
      </button>{' '}
      <button
        type="button"
        disabled={count === 0}
        onClick={() => view?.getEngine()?.showOnlyItems(selected)}
      >
        Show only the selection
      </button>
    </>
  )
}

/** Starts without cameras, with German texts and the note below the graph. */
export function NetworkWithoutCameras() {
  const [view, setView] = useState<GraphRef | null>(null)
  const [hidden, setHidden] = useState<GraphHiddenItems>()
  const note: GraphHiddenNoteProps = {
    // Only outside the graph. Inside, use `position` for the corner.
    view,
    className: 'hidden-note',
    style: { minHeight: 48 },
    labels: {
      hidden: (count) => `${count} ausgeblendet`,
      undo: 'Rückgängig',
      showAll: 'Alle zeigen'
    },
    onHiddenItemsChange: setHidden
  }
  return (
    <>
      <Graph
        graph={graph}
        ariaLabel="Büronetz"
        style={{ width: '100%', height: 360 }}
        onReady={(ready) => {
          setView(ready)
          ready.getEngine()?.setHiddenItems({
            nodeIds: names.filter((name) => name.startsWith('Camera'))
          })
        }}
      >
        <GraphContextMenu
          items={(target, engine) =>
            getHideMenuItems(engine, target, {
              hide: 'Ausblenden',
              hideSelected: (count) => `${count} ausblenden`,
              showOnly: 'Nur das zeigen',
              showOnlySelected: (count) => `Nur ${count} zeigen`,
              undo: 'Rückgängig',
              showAll: 'Alle zeigen'
            })
          }
        />
      </Graph>
      <GraphHiddenNote {...note} />
      <output>{hidden ? `Verborgen: ${hidden.nodeIds.join(', ')}` : ''}</output>
    </>
  )
}
