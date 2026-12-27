import type { GraphId } from '@graphspotlight/core'
import {
  createEditCommands,
  createEditHistory,
  type EditCommand,
  type EditCommandKeys,
  type EditCommandResult,
  type EditSelection
} from '@graphspotlight/editing'
import {
  createGraphEngine,
  type GraphEngineNodesMovedEvent
} from '@graphspotlight/engine'
import {
  attachGraphInput,
  attachGraphItemList,
  type GraphInputHost
} from '@graphspotlight/interactions'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

const menu = {
  nodes: [
    { id: 'soup', label: 'Soup', position: { x: -160, y: -50 } },
    { id: 'bread', label: 'Bread', position: { x: -20, y: 60 } },
    { id: 'pasta', label: 'Pasta', position: { x: 60, y: -60 } },
    { id: 'cake', label: 'Cake', position: { x: 180, y: 20 } }
  ],
  edges: [
    { id: 'soup-bread', source: 'soup', target: 'bread' },
    { id: 'soup-pasta', source: 'soup', target: 'pasta' },
    { id: 'pasta-cake', source: 'pasta', target: 'cake' }
  ]
}

// Your own keys. The other commands keep theirs.
const keys: EditCommandKeys = {
  duplicate: ['Mod+D', 'Alt+D'],
  'select-all': 'Mod+A'
}

const reasons = {
  empty: 'nothing to do',
  busy: 'another edit is open',
  blocked: 'the menu is locked',
  conflict: 'the menu has changed since'
}

export function mountMenuEditor(
  container: HTMLElement,
  report: (text: string, worked?: boolean) => void
) {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph: menu,
    renderer,
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    })
  })
  engine.mount(container)
  const host: GraphInputHost = engine
  const input = attachGraphInput(container, host, renderer, {
    policy: { dragSelectedNodes: true, modifiedClickSelection: 'toggle' }
  })
  const select = ({ nodeIds, edgeIds }: EditSelection) =>
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: nodeIds,
      selectedEdgeIds: edgeIds
    })
  const removeList = attachGraphItemList(container, engine, {
    onSelectionChange: ({ selectedNodeIds, selectedEdgeIds }) =>
      select({ nodeIds: selectedNodeIds, edgeIds: selectedEdgeIds })
  })

  let isLocked = false
  let copies = 0
  const history = createEditHistory(engine.store)

  const describe = ({ nodeIds, edgeIds }: EditSelection) =>
    `${nodeIds.length} dishes and ${edgeIds.length} links selected`
  const show = (result: EditCommandResult) => {
    if (result.ok)
      report(`${result.command}: ${describe(result.selection)}`, result.ok)
    else report(`${result.command}: ${reasons[result.reason]}`, result.ok)
  }
  const commands = createEditCommands(engine, {
    history,
    // Moves arrive below, with a text of their own.
    recordMoves: false,
    canRun: (command) => !isLocked || command === 'copy',
    pasteOffset: { x: 30, y: 60 },
    createId: (original) => `${original}, helping ${++copies + 1}`,
    systemClipboard: true,
    labels: { delete: 'Take off the menu', paste: 'Paste dishes' },
    onSelect: select,
    onResult: show
  })
  const unbindKeys = commands.bindKeys(container, keys)

  const recordMove = (event: GraphEngineNodesMovedEvent) => {
    history.recordMove(event.from, 'Move dishes')
    report(
      `${event.type}: ${event.from.length} in version ${event.snapshotVersion}`
    )
  }
  const stopMoves = engine.onLifecycle('nodes:moved', recordMove)
  const stopLayouts = engine.store.on('node:positions-updated', (event) => {
    if (event.source === 'layout') report('arranged, and you can still undo')
  })

  return {
    run: (command: EditCommand) => commands.run(command),
    lock(locked: boolean) {
      isLocked = locked
    },
    /** Your own arrangement. Named as a layout, it does not get in the way of undo. */
    arrange() {
      const nodes = engine.store.getNodes()
      engine.store.updateNodePositions(
        nodes.map(({ id }, index) => ({
          id,
          position: { x: ((index % 4) - 1.5) * 110, y: (index >> 2) * 80 - 40 }
        })),
        { source: 'layout' }
      )
    },
    /** Your own way to move a node counts like a drag. */
    moveUp(id: GraphId) {
      const position = engine.store.getNode(id)?.position
      if (!position) return
      engine.updateNodePosition(id, { x: position.x, y: position.y - 40 })
      host.reportMove?.([{ id, position }])
    },
    destroy() {
      stopMoves()
      stopLayouts()
      unbindKeys()
      commands.dispose()
      history.dispose()
      removeList()
      input()
      engine.destroy()
    }
  }
}
