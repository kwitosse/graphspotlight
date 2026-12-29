import {
  attachGraphChanges,
  createGraphEngine,
  startInitialLayout,
  type GraphChangeKind,
  type GraphChangeSet,
  type GraphChangesHandle,
  type GraphChangesOptions,
  type GraphChangesVersion
} from '@graphspotlight/engine'
import type { GraphSnapshot } from '@graphspotlight/core'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

const names: Record<GraphChangeKind, string> = {
  added: 'new',
  removed: 'removed',
  changed: 'changed'
}
const toText = (changes: GraphChangeSet | null) =>
  changes
    ? [
        `${changes.addedNodeIds.length} ${names.added}`,
        `${changes.removedNodeIds.length} ${names.removed}`,
        `${changes.changedNodeIds.length} ${names.changed}`,
        `${changes.addedEdgeIds.length + changes.removedEdgeIds.length + changes.changedEdgeIds.length} steps differ`
      ].join(', ')
    : 'Nothing to compare'

/** Compares the graph with how it was at the start. The project is invented. */
export function mountProject(
  surface: HTMLElement,
  element: HTMLElement,
  report: (text: string) => void
) {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph: {
      nodes: ['Idea', 'Draft', 'Review', 'Print', 'Mailing'].map((id) => ({
        id,
        label: id,
        data: { copies: 100 }
      })),
      edges: [
        { id: 'a', source: 'Idea', target: 'Draft', directed: true },
        { id: 'b', source: 'Draft', target: 'Review', directed: true },
        { id: 'c', source: 'Review', target: 'Print', directed: true },
        { id: 'd', source: 'Review', target: 'Mailing', directed: true }
      ]
    },
    renderer,
    viewport: createViewport({
      width: surface.clientWidth,
      height: surface.clientHeight
    })
  })
  engine.mount(surface)
  startInitialLayout(engine)
  const input = attachGraphInput(surface, engine, renderer)

  let start: GraphSnapshot | null = null
  const options = (): GraphChangesOptions => ({
    before: start,
    defaultOpen: true,
    onChangesChange: (changes) => report(toText(changes)),
    onError: (error) => report(String(error))
  })
  const changes: GraphChangesHandle = attachGraphChanges(
    element,
    engine,
    options()
  )
  return {
    /** Later changes are compared with the graph as it is now. */
    change() {
      start ??= engine.snapshot()
      changes.update(options())
      engine.store.updateNodeData('Print', { copies: 500 })
      engine.store.removeNode('Mailing')
      const { x, y } = engine.store.getNode('Print')!.position ?? { x: 0, y: 0 }
      engine.store.addNode({
        id: 'Podcast',
        label: 'Podcast',
        data: { copies: 1 },
        position: { x: x + 120, y }
      })
      engine.store.addEdge({
        id: 'e',
        source: 'Print',
        target: 'Podcast',
        directed: true
      })
    },
    next: () => changes.next(),
    previous: () => changes.previous(),
    show: (version: GraphChangesVersion) => changes.setVersion(version),
    destroy() {
      changes()
      input()
      engine.destroy()
    }
  }
}
