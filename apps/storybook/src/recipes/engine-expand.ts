import {
  attachGraphContextMenu,
  attachGraphExpand,
  createGraphEngine,
  getExpandMenuItems,
  type GraphExpandHandle,
  type GraphExpandOptions
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

/** Every number leads to its double and to the one after that. */
const load: GraphExpandOptions['load'] = ({ node: { id } }) => {
  const next = [2 * Number(id), 2 * Number(id) + 1]
  return {
    nodes: next.map((id) => ({ id: String(id), label: String(id) })),
    edges: next.map((to) => ({
      id: `${id} to ${to}`,
      source: id,
      target: String(to),
      directed: true
    }))
  }
}

export function mountNumbers(surface: HTMLElement) {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph: {
      nodes: [{ id: '1', label: '1', position: { x: 0, y: 0 } }],
      edges: []
    },
    renderer
  })
  engine.mount(surface)
  const input = attachGraphInput(surface, engine, renderer)
  const options: GraphExpandOptions = {
    load,
    buttons: 'all',
    // The node also shows the message and a button to try again.
    onError: (error) => console.warn(error)
  }
  const expand: GraphExpandHandle = attachGraphExpand(engine, options)
  attachGraphContextMenu(engine, {
    items: (target) => getExpandMenuItems(engine, target)
  })
  engine.render()
  return {
    openFirst: () => expand.open('1'),
    closeAll() {
      for (const id of expand.getOpened()) expand.close(id)
    },
    /** The buttons go away. A double click still works. */
    hideButtons: () => expand.update({ ...options, buttons: 'none' }),
    destroy() {
      expand()
      input()
      engine.destroy()
    }
  }
}
