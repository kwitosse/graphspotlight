import { expect, it } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

it('raises the dragged node and resolves equal edge distances in selected paint order', () => {
  const engine = createGraphEngine({
    raiseActiveItems: true,
    renderer: new CanvasGraphRenderer(),
    viewport: createViewport({ width: 800, height: 600 }),
    graph: {
      nodes: [
        { id: 0, position: { x: 0, y: 0 } },
        { id: 'upper', position: { x: 60, y: 0 } },
        { id: 'a', position: { x: -200, y: -110 } },
        { id: 'b', position: { x: 200, y: -110 } },
        { id: 'c', position: { x: -200, y: -110 } },
        { id: 'd', position: { x: 200, y: -110 } }
      ],
      edges: [
        { id: 'first', source: 'a', target: 'b' },
        { id: 'second', source: 'c', target: 'd' }
      ]
    },
    theme: { node: { radius: 50 } }
  })
  const original = engine.snapshot()
  const nodePoint = { x: 420, y: 300 }
  const edgePoint = { x: 400, y: 190 }
  const interaction = {
    selectedNodeIds: ['upper'],
    selectedEdgeIds: ['first'],
    draggingNodeId: 0
  }
  try {
    expect(engine.pick(nodePoint)).toMatchObject({ nodeId: 'upper' })
    expect(engine.pick(edgePoint)).toMatchObject({ edgeId: 'second' })
    engine.setInteractionState(interaction)
    expect(engine.pick(nodePoint)).toMatchObject({ nodeId: 0 })
    expect(engine.pick(edgePoint)).toMatchObject({ edgeId: 'first' })
    engine.setRaiseActiveItems(false)
    expect(engine.pick(nodePoint)).toMatchObject({ nodeId: 'upper' })
    expect(engine.pick(edgePoint)).toMatchObject({ edgeId: 'second' })
    expect(engine.getInteractionState()).toMatchObject(interaction)
    expect(engine.snapshot()).toEqual(original)
  } finally {
    engine.destroy()
  }
})
