import { Window } from 'happy-dom'
import { describe, expect, it } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphCompanion,
  createGraphExploration
} from '@graphspotlight/interactions'

describe('native graph companion', () => {
  it('updates qualifiers after an endpoint-only refresh with the same search results', () => {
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
    const exploration = createGraphExploration(engine)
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
})
