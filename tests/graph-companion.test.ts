import { Window } from 'happy-dom'
import { describe, expect, it, vi } from 'vitest'
import type { GraphNode } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphCompanion,
  createGraphExploration
} from '@graphspotlight/interactions'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

describe('native graph companion', () => {
  it('mounts and exercises selection and focus without a renderer or Canvas context', async () => {
    const window = new Window()
    const getContext = vi
      .spyOn(window.HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(null)
    const view = window.document.createElement('div') as unknown as HTMLElement
    const companion = window.document.createElement(
      'div'
    ) as unknown as HTMLElement
    const graph = { nodes: [{ id: 'n', label: 'Gateway' }] }
    const engine = createGraphEngine({ graph, resizeObserverFactory: null })
    const canvas = createGraphEngine({
      graph,
      renderer: new CanvasGraphRenderer(),
      resizeObserverFactory: null
    })
    const exploration = createGraphExploration(engine)
    const detach = attachGraphCompanion(companion, exploration)
    try {
      engine.mount(view)
      engine.resize({ width: 640, height: 360 })
      engine.render()
      expect(engine.getViewport()).toMatchObject({ width: 640, height: 360 })
      expect(getContext).not.toHaveBeenCalled()
      expect(engine.pick({ x: 320, y: 180 })).toBeNull()
      companion
        .querySelector<HTMLButtonElement>('[aria-label="Focus node Gateway"]')!
        .click()
      const selection = companion.querySelector<HTMLInputElement>(
        '[aria-label="Select node Gateway"]'
      )!
      selection.checked = true
      selection.dispatchEvent(new window.Event('change') as unknown as Event)
      expect(engine.getInteractionState()).toMatchObject({
        focusedNodeId: 'n',
        selectedNodeIds: ['n']
      })
      expect(() => canvas.mount(view)).toThrow(
        'CanvasGraphRenderer requires a 2D canvas context.'
      )
      expect(getContext).toHaveBeenCalledTimes(1)
      expect(getContext).toHaveBeenCalledWith('2d')
      expect(view.querySelector('canvas')).toBeNull()
    } finally {
      detach()
      exploration.destroy()
      engine.destroy()
      canvas.destroy()
      getContext.mockRestore()
      await window.happyDOM.close()
    }
  })

  it('keeps prototype filters, search text and the subscription receiver', () => {
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'included' }, { id: 'excluded' }], edges: [] }
    })
    let subscriptions = 0
    let cleanups = 0
    class Options {
      #included = 'included'

      nodeFilter(node: GraphNode) {
        return node.id === this.#included
      }

      nodeText() {
        return `alias-${this.#included}`
      }

      subscribe(refresh: () => void) {
        expect(this.#included).toBe('included')
        subscriptions++
        const unsubscribe = engine.onAny(refresh)
        return () => {
          unsubscribe()
          cleanups++
        }
      }
    }
    const exploration = createGraphExploration(engine, new Options())
    try {
      const keys = () => exploration.getState().items.map(({ key }) => key)
      expect(keys()).toEqual(['node:included'])
      exploration.setQuery('alias-included')
      expect(keys()).toEqual(['node:included'])
      exploration.setQuery('excluded')
      expect(keys()).toEqual([])
      expect(subscriptions).toBe(1)
    } finally {
      exploration.destroy()
      engine.destroy()
    }
    expect(cleanups).toBe(1)
  })

  it('resolves complete-name collisions and keeps the same names after search and reorder', () => {
    const window = new Window()
    const container = window.document.body as unknown as HTMLElement
    const endpoint = 'B, edge ID p'
    const nodes = ['A', 'B', 'C', endpoint].map((id) => ({ id }))
    const connection = { source: 'A', label: 'Supplies', directed: true }
    const edges = [
      { ...connection, target: 'B', id: 'p' },
      { ...connection, target: 'B', id: 'q' },
      { ...connection, target: endpoint, id: 'with-punctuation' },
      { ...connection, target: 'C', id: 'ac' },
      {
        ...connection,
        target: 'C',
        id: 'literal',
        label: 'Supplies, from A to C'
      },
      {
        ...connection,
        target: 'B',
        id: 'reserved',
        label: 'Supplies, from A to B [edge ID p]'
      },
      { ...connection, target: 'B', id: 'compact', label: 'Reports to' }
    ]
    const engine = createGraphEngine({ graph: { nodes, edges } })
    const exploration = createGraphExploration(engine)
    const dispose = attachGraphCompanion(container, exploration)
    try {
      const titles = () =>
        new Map(
          Array.from(
            container.querySelectorAll<HTMLLIElement>(
              '[data-graphora-item^="edge:"]'
            ),
            (row) => {
              const title = row.querySelector('button')!.textContent!
              expect(
                row.querySelector('button')!.getAttribute('aria-label')
              ).toBe(`Focus edge ${title}`)
              expect(
                row.querySelector('input')!.getAttribute('aria-label')
              ).toBe(`Select edge ${title}`)
              return [row.dataset.graphoraItem!.slice(5), title] as const
            }
          )
        )
      const before = titles()
      expect(new Set(before.values()).size).toBe(edges.length)
      expect(before.get('literal')).toBe('Supplies, from A to C')
      expect(before.get('reserved')).toBe(edges[5]!.label)
      expect(before.get('compact')).toBe('Reports to')
      expect(before.get('p')).toContain('[edge ID p]')
      for (const { id } of edges) {
        expect(exploration.focus({ type: 'edge', edgeId: id })).toBe(true)
        expect(
          container.querySelector('[role="status"]')?.textContent
        ).toContain(`Focused ${before.get(id)}.`)
      }
      exploration.setQuery('with-punctuation')
      expect([...titles()]).toEqual([
        ['with-punctuation', before.get('with-punctuation')]
      ])
      engine.loadGraph({ nodes, edges: [...edges].reverse() })
      exploration.setQuery('')
      expect(titles()).toEqual(before)
    } finally {
      dispose()
      exploration.destroy()
      engine.destroy()
    }
  })

  it('checks completed names and keeps nodes first with a structural controller', () => {
    const window = new Window()
    const container = window.document.body as unknown as HTMLElement
    const edge = { source: 'A', target: 'B', label: 'Supplies' }
    const engine = createGraphEngine({
      graph: {
        nodes: [{ id: 'A' }, { id: 'B' }],
        edges: [
          { ...edge, id: 'p' },
          { ...edge, id: 'q' },
          { ...edge, id: 'literal', label: 'Supplies, edge ID p' }
        ]
      }
    })
    const exploration = createGraphExploration(engine)
    const dispose = attachGraphCompanion(container, {
      ...exploration,
      getState() {
        const state = exploration.getState()
        return { ...state, items: [...state.items].reverse() }
      }
    })
    try {
      expect(
        Array.from(
          container.querySelectorAll('li button'),
          (button) => button.textContent
        )
      ).toEqual([
        'B',
        'A',
        'Supplies, edge ID p',
        'Supplies, edge ID q',
        'Supplies [edge ID p]'
      ])
    } finally {
      dispose()
      exploration.destroy()
      engine.destroy()
    }
  })

  it('updates qualifiers after an endpoint-only refresh with the same search results', async () => {
    const window = new Window()
    const container = window.document.body as unknown as HTMLElement
    const nodes = [{ id: 'A' }, { id: 'B' }, { id: 'C' }]
    const primary = {
      id: 'ab-primary',
      label: 'Supplies',
      source: 'A',
      target: 'B',
      directed: true
    }
    const secondary = { ...primary, id: 'ab-secondary' }
    const engine = createGraphEngine({
      graph: { nodes, edges: [primary, secondary] }
    })
    const exploration = createGraphExploration(engine, {
      subscribe: (refresh) => engine.onAny(refresh)
    })
    exploration.setQuery('ab-secondary')
    const dispose = attachGraphCompanion(container, exploration, {
      pageSize: 1
    })
    try {
      const button = container.querySelector(
        '[data-graphora-item="edge:ab-secondary"] button'
      )
      expect(button?.textContent).toBe(
        'Supplies, from A to B, edge ID ab-secondary'
      )
      engine.loadGraph({
        nodes,
        edges: [primary, { ...secondary, target: 'C' }]
      })
      exploration.refresh()
      expect(
        container.querySelector(
          '[data-graphora-item="edge:ab-secondary"] button'
        )
      ).toBe(button)
      expect(button?.textContent).toBe('Supplies, from A to C')
      expect(exploration.getState().items).toHaveLength(1)
      engine.loadGraph({ nodes, edges: [primary, secondary] })
      await Promise.resolve()
      expect(button?.textContent).toBe(
        'Supplies, from A to B, edge ID ab-secondary'
      )
    } finally {
      dispose()
      dispose()
      expect(container.children).toHaveLength(0)
      exploration.destroy()
      engine.destroy()
    }
  })

  it('rejects invalid page sizes before mounting', () => {
    const window = new Window()
    const container = window.document.body as unknown as HTMLElement
    const engine = createGraphEngine({ graph: { nodes: [], edges: [] } })
    const exploration = createGraphExploration(engine)
    try {
      for (const pageSize of [
        0,
        -1,
        1.5,
        Number.NaN,
        Infinity,
        Number.MAX_SAFE_INTEGER + 1
      ]) {
        expect(() =>
          attachGraphCompanion(container, exploration, { pageSize })
        ).toThrow(RangeError)
      }
      expect(container.children).toHaveLength(0)
    } finally {
      exploration.destroy()
      engine.destroy()
    }
  })

  it('keeps parallel IDs distinct when their whitespace is normalized', () => {
    const window = new Window()
    const container = window.document.body as unknown as HTMLElement
    const ids = [
      '',
      'empty string',
      'x y',
      'x  y',
      'Unicode code points no characters'
    ]
    const engine = createGraphEngine({
      graph: {
        nodes: [{ id: 'A' }, { id: 'B' }],
        edges: ids.map((id) => ({
          id,
          source: 'A',
          target: 'B',
          label: 'Supplies'
        }))
      }
    })
    const exploration = createGraphExploration(engine)
    const dispose = attachGraphCompanion(container, exploration)
    try {
      const names = Array.from(
        container.querySelectorAll('[data-graphora-item^="edge:"] button'),
        (button) =>
          button.getAttribute('aria-label')?.replace(/\s+/g, ' ').trim()
      )
      expect(names).toHaveLength(ids.length)
      expect(new Set(names).size).toBe(ids.length)
    } finally {
      dispose()
      exploration.destroy()
      engine.destroy()
    }
  })
})
