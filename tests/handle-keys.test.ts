// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { GRAPHORA_NODE_SIZE_ATTRIBUTE } from '@graphspotlight/core'
import {
  createDiagramTools,
  createEdgeEditing,
  createEditHistory,
  createHandleKeys,
  type DiagramToolsOptions,
  type EdgeEditingOptions,
  type HandleKeysOptions,
  type KeyHandleEvent
} from '@graphspotlight/editing'
import {
  createGraphEngine,
  installGraphExtension
} from '@graphspotlight/engine'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

const SIZE = GRAPHORA_NODE_SIZE_ATTRIBUTE
const box = { [SIZE]: { width: 80, height: 40 } }

/** An app may take its time to accept a new end. */
async function until(isTrue: () => boolean) {
  for (let turn = 0; turn < 100 && !isTrue(); turn += 1)
    await new Promise((resolve) => setTimeout(resolve, 5))
  expect(isTrue()).toBe(true)
}

interface Setup {
  readonly nodes?: readonly string[]
  readonly edges?: readonly string[]
  readonly tools?: Partial<DiagramToolsOptions>
  readonly editing?: Partial<EdgeEditingOptions>
  readonly keys?: Partial<HandleKeysOptions>
}

/** A graph with all handles and one selected item. Ends with `close`. */
function open({ nodes = [], edges = [], tools, editing, keys }: Setup) {
  // happy-dom has no Canvas. A browser draws for real.
  const probe = document.createElement('canvas').getContext('2d')
  const stub = probe
    ? undefined
    : vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
        () =>
          new Proxy(
            {},
            {
              get: (_, name) =>
                name === 'measureText'
                  ? () => ({ width: 10 })
                  : () => undefined,
              set: () => true
            }
          ) as never
      )
  const container = document.createElement('div')
  container.tabIndex = 0
  container.style.cssText = 'position:relative;width:600px;height:400px'
  document.body.append(container)
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    renderer,
    viewport: createViewport({ width: 600, height: 400 }),
    theme: { node: { shape: 'rounded-rect' } },
    graph: {
      nodes: [
        { id: 'a', label: 'Order', position: { x: -200, y: 0 } },
        { id: 'b', label: 'Payment', position: { x: 0, y: -100 } },
        { id: 'c', label: 'Invoice', position: { x: 0, y: 100 } },
        { id: 'd', label: 'Shipping', position: { x: 200, y: 0 } }
      ].map((node) => ({ ...node, attributes: box })),
      edges: [{ id: 'ab', source: 'a', target: 'b' }]
    },
    interaction: { selectedNodeIds: nodes, selectedEdgeIds: edges }
  })
  engine.mount(container)
  const history = createEditHistory(engine.store)
  const common = { renderer, container, history }
  const diagram = createDiagramTools({ ...common, rectangles: {}, ...tools })
  const ends = createEdgeEditing({ ...common, ...editing })
  const handles = createHandleKeys({
    container,
    tools: diagram,
    edges: ends,
    ...keys
  })
  const extensions = [diagram, ends, handles].map((extension) =>
    installGraphExtension(engine, extension)
  )
  engine.render()
  const buttons = () => [
    ...container.querySelectorAll<HTMLElement>('[role=button]')
  ]
  return {
    engine,
    history,
    container,
    extensions,
    names: () => buttons().map((item) => item.getAttribute('aria-label')),
    focus: (name: string) =>
      buttons()
        .find((item) => item.getAttribute('aria-label') === name)!
        .focus(),
    focused: () => document.activeElement?.getAttribute('aria-label'),
    said: () => container.querySelector('[role=status]')?.textContent,
    /** Presses keys on the element with the focus. */
    press: (...keys: string[]) => {
      for (const key of keys) {
        const parts = key.split('+')
        document.activeElement!.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: parts.at(-1),
            shiftKey: parts.includes('Shift'),
            ctrlKey: parts.includes('Control'),
            bubbles: true,
            cancelable: true
          })
        )
        engine.render()
      }
    },
    size: (id: string) => engine.store.getNode(id)!.attributes[SIZE],
    bends: () => engine.store.getEdge('ab')!.attributes.bends,
    close: () => {
      engine.destroy()
      container.remove()
      stub?.mockRestore()
    }
  }
}

describe('handles without a pointer', () => {
  it('names the handles of the one selected item', () => {
    const view = open({ nodes: ['a'] })
    expect(view.names()).toEqual([
      'Size of Order, top left',
      'Size of Order, top right',
      'Size of Order, bottom right',
      'Size of Order, bottom left'
    ])
    view.engine.setInteractionState({
      selectedNodeIds: [],
      selectedEdgeIds: ['ab']
    })
    view.engine.render()
    expect(view.names()).toEqual([
      'Start of Order to Payment',
      'New bend, Order to Payment',
      'End of Order to Payment'
    ])
    view.engine.setInteractionState({
      selectedNodeIds: ['a', 'b'],
      selectedEdgeIds: []
    })
    view.engine.render()
    expect(view.names()).toEqual([])
    view.close()
  })

  it('resizes a rectangle as one step and keeps the opposite corner', () => {
    const view = open({ nodes: ['a'] })
    view.focus('Size of Order, bottom right')
    view.press('ArrowRight', 'Shift+ArrowRight', 'ArrowDown')
    expect(view.said()).toBe('140 by 50')
    expect(view.size('a')).toEqual({ width: 80, height: 40 })
    view.press('Enter')
    expect(view.said()).toBe('Done, 140 by 50')
    expect(view.size('a')).toEqual({ width: 140, height: 50 })
    expect(view.engine.store.getNode('a')!.position).toEqual({ x: -170, y: 5 })
    expect(view.focused()).toBe('Size of Order, bottom right')
    view.history.undo()
    expect(view.size('a')).toEqual({ width: 80, height: 40 })
    expect(view.history.getState().canUndo).toBe(false)
    view.close()
  })

  it('stops at the limits, and the next key works at once', () => {
    const view = open({ nodes: ['a'], tools: { rectangles: { maxWidth: 95 } } })
    view.focus('Size of Order, top right')
    view.press('ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight')
    expect(view.said()).toBe('No change')
    view.press('ArrowLeft')
    expect(view.said()).toBe('90 by 40')
    view.press('Escape')
    expect(view.said()).toBe('Cancelled')
    expect(view.size('a')).toEqual({ width: 80, height: 40 })
    expect(view.history.getState().canUndo).toBe(false)
    view.close()
  })

  it('keeps the proportions and follows a grid', () => {
    const view = open({
      nodes: ['a'],
      tools: { rectangles: { preserveAspectRatio: true }, grid: () => 20 }
    })
    view.focus('Size of Order, top left')
    // Up is outward at the top, as left is.
    view.press('ArrowUp', 'ArrowLeft', 'Enter')
    expect(view.size('a')).toEqual({ width: 120, height: 60 })
    view.close()
  })

  it('changes a circle with any arrow key', () => {
    const view = open({ nodes: ['a'], tools: { rectangles: undefined } })
    view.engine.setTheme({ node: { shape: 'circle', radius: 20 } })
    view.engine.store.updateNodeAttributes('a', { [SIZE]: null })
    view.engine.render()
    view.focus('Size of Order')
    view.press('ArrowRight', 'ArrowDown', 'ArrowLeft', 'Enter')
    expect(view.said()).toBe('Done, 60 by 60')
    view.history.undo()
    expect(view.history.getState().canUndo).toBe(false)
    view.close()
  })

  it('adds, moves and removes a bend', () => {
    const view = open({ edges: ['ab'] })
    view.focus('New bend, Order to Payment')
    view.press('ArrowDown', 'ArrowRight')
    expect(view.focused()).toBe('Bend 1 of 1, Order to Payment')
    expect(view.said()).toBe('10 right, 10 down')
    view.press('Enter')
    expect(view.bends()).toHaveLength(1)
    const [first] = view.bends() as { x: number; y: number }[]
    view.press('Shift+ArrowLeft', 'Enter')
    expect(view.bends()).toEqual([{ x: first.x - 50, y: first.y }])
    view.press('Delete')
    expect(view.bends()).toBeUndefined()
    expect(view.said()).toBe('Bend removed')
    expect(view.focused()).toBe('New bend, Order to Payment')
    view.history.undo()
    view.history.undo()
    expect(view.bends()).toEqual([first])
    view.history.undo()
    expect(view.bends()).toBeUndefined()
    view.close()
  })

  it('moves an edge end to the nodes that the rules allow', async () => {
    const view = open({
      edges: ['ab'],
      editing: { validate: ({ target }) => target.nodeId !== 'c' }
    })
    view.focus('End of Order to Payment')
    view.press('Enter')
    expect(view.said()).toBe('Choose a node with the arrow keys')
    view.press('ArrowRight')
    expect(view.said()).toBe('Shipping')
    view.press('ArrowLeft', 'i')
    expect(view.said()).toBe('No change')
    view.press('Escape', 's', 'Enter')
    await until(() => view.said() === 'Done, Shipping')
    expect(view.engine.store.getEdge('ab')!.target).toBe('d')
    view.engine.render()
    expect(view.focused()).toBe('End of Order to Shipping')
    view.history.undo()
    expect(view.engine.store.getEdge('ab')!.target).toBe('b')
    view.close()
  })

  it('says why an app declined, and Escape leaves the edge as it was', async () => {
    const view = open({ edges: ['ab'], editing: { confirm: () => false } })
    view.focus('End of Order to Payment')
    view.press('ArrowRight', 'Escape')
    expect(view.said()).toBe('Cancelled')
    view.press('ArrowRight', 'Enter')
    await until(() => view.said() === 'The connection was declined.')
    expect(view.engine.store.getEdge('ab')!.target).toBe('b')
    view.close()
  })

  it('keeps a change when the focus goes on to another control', () => {
    const view = open({ nodes: ['a'] })
    view.focus('Size of Order, bottom right')
    view.press('ArrowRight')
    view.focus('Size of Order, bottom left')
    expect(view.size('a')).toEqual({ width: 90, height: 40 })
    view.close()
  })

  it('ends the change when the data changes or the tools go away', () => {
    const view = open({ nodes: ['a'] })
    view.focus('Size of Order, bottom right')
    view.press('ArrowRight')
    view.engine.store.updateNodeAttributes('a', { note: 1 })
    view.engine.render()
    expect(view.said()).toBe('Cancelled')
    view.press('ArrowRight')
    for (const extension of view.extensions.reverse()) extension.dispose()
    expect(view.size('a')).toEqual({ width: 80, height: 40 })
    expect(view.names()).toEqual([])
    expect(document.activeElement).toBe(view.container)
    view.close()
  })

  it('moves the view to a handle outside of it', () => {
    const view = open({ nodes: ['a'] })
    view.engine.setViewport({
      ...view.engine.getViewport(),
      center: { x: 400, y: 0 }
    })
    view.engine.render()
    view.focus('Size of Order, top left')
    // The corner lies at -240 and keeps 24 pixels to the side.
    expect(view.engine.getViewport().center.x).toBe(-240 - 24 + 300)
    view.close()
  })

  it('takes other texts and step sizes', () => {
    const events: KeyHandleEvent[] = []
    const view = open({
      nodes: ['a'],
      keys: {
        step: 4,
        largeStep: 2,
        labels: {
          group: 'Griffe',
          handle: ({ name, side }) => `${name} ${String(side)}`,
          event: (event) => {
            events.push(event)
            return event.type
          }
        }
      }
    })
    const group = view.container.querySelector('[role=application]')!
    expect(group.getAttribute('aria-label')).toBe('Griffe')
    view.focus('Order se')
    view.press('Shift+ArrowRight')
    expect(events.at(-1)).toMatchObject({
      type: 'moved',
      size: { width: 88, height: 40 },
      handle: { kind: 'resize', id: 'a', side: 'se' }
    })
    expect(() =>
      createHandleKeys({ container: view.container, step: 0 })
    ).toThrow('positive')
    view.close()
  })

  it('reports what a text needs to know about a bend and an edge end', async () => {
    const events: KeyHandleEvent[] = []
    const view = open({
      edges: ['ab'],
      editing: { confirm: () => false },
      keys: {
        id: 'my-handles',
        labels: {
          instructions: '',
          event: (event) => {
            events.push(event)
            return ''
          }
        }
      }
    })
    const [first] = view.container.querySelectorAll('[role=button]')
    expect(first.hasAttribute('aria-describedby')).toBe(false)
    view.engine.store.updateNodeAttributes('d', {
      ports: [
        { id: 'in', side: 'left', direction: 'in' },
        { id: 'out', side: 'right', direction: 'out' }
      ]
    })
    view.engine.render()
    view.focus('New bend, Order to Payment')
    view.press('ArrowUp', 'Enter')
    const moved = events.at(-2)!
    expect(moved.offset).toEqual({ x: 0, y: -10 })
    expect(moved.handle.itemType).toBe('edge')
    expect([moved.handle.position, moved.handle.count]).toEqual([1, 1])

    view.focus('End of Order to Payment')
    view.press('s')
    const chosen = events.at(-1)!
    expect(chosen.handle.end).toBe('target')
    // Only the port that takes an arriving edge.
    expect(chosen.target?.name).toBe('Shipping')
    expect(chosen.target?.portId).toBe('in')
    view.press('Enter')
    await until(() => events.at(-1)!.type === 'rejected')
    expect(events.at(-1)!.message).toBe('The connection was declined.')
    view.close()
  })
})
