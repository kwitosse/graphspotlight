import { describe, expect, it } from 'vitest'
import {
  createGraphEngine,
  type GraphEdgeAnchorInput
} from '@graphspotlight/engine'
import { createHierarchicalLayout } from '@graphspotlight/layouts'

describe('edge anchors', () => {
  it('know the way that the layout found until a node moves', async () => {
    const routes = new Map<unknown, GraphEdgeAnchorInput['route']>()
    const engine = createGraphEngine({
      renderer: {
        mount() {},
        unmount() {},
        resize() {},
        pick: () => null,
        render() {}
      },
      graph: {
        nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
        edges: [
          { id: 'ab', source: 'a', target: 'b' },
          { id: 'ac', source: 'a', target: 'c' }
        ]
      },
      layout: createHierarchicalLayout({
        direction: 'LR',
        edgeRouting: 'orthogonal'
      }),
      edgeAnchors({ edge, route }) {
        routes.set(edge.id, route)
        return null
      }
    })
    engine.mount(
      typeof document === 'undefined'
        ? ({} as HTMLElement)
        : document.createElement('div')
    )
    await engine.runLayout()
    engine.render()
    const position = (id: string) => {
      const { x, y } = engine
        .snapshot()
        .nodes.find((node) => node.id === id)!.position!
      return { x, y }
    }
    const route = routes.get('ab')!
    expect(route.length).toBeGreaterThan(2)
    expect(route[0]).toEqual(position('a'))
    expect(route.at(-1)).toEqual(position('b'))

    engine.updateNodePosition('b', { x: 500, y: 500 })
    engine.render()
    expect(routes.get('ab')).toBeUndefined()
    engine.destroy()
  })
})
