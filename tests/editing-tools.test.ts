import { describe, expect, it } from 'vitest'
import {
  createGraphEngine,
  installGraphExtension
} from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  resolveEdgeGeometries,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import {
  createDiagramTools,
  createPortAnchorResolver,
  createPortModel
} from '@graphspotlight/editing'

describe('bend points', () => {
  it('reads only complete, finite bend lists', () => {
    const model = createPortModel()
    expect(
      model.getEdgeBends({ attributes: { bends: [{ x: 1, y: 2 }] } })
    ).toEqual([{ x: 1, y: 2 }])
    expect(model.getEdgeBends({ attributes: { bends: [{ x: 1 }] } })).toEqual(
      []
    )
    expect(model.getEdgeBends({ attributes: { bends: 'no' } })).toEqual([])
    expect(
      createPortModel({ bendsAttribute: 'waypoints' }).getEdgeBends({
        attributes: { waypoints: [{ x: 0, y: 0 }] }
      })
    ).toHaveLength(1)
  })

  it('routes edges through bends in drawing, picking and export geometry', () => {
    const renderer = new CanvasGraphRenderer()
    let snapshot: RenderSnapshot | undefined
    const pick = renderer.pick.bind(renderer)
    renderer.pick = (point, value) => {
      snapshot = value
      return pick(point, value)
    }
    const engine = createGraphEngine({
      renderer,
      edgeAnchors: createPortAnchorResolver(),
      graph: {
        nodes: [
          { id: 'a', position: { x: 0, y: 0 } },
          { id: 'b', position: { x: 200, y: 0 } }
        ],
        edges: [
          {
            id: 'ab',
            source: 'a',
            target: 'b',
            attributes: { bends: [{ x: 100, y: -80 }] }
          }
        ]
      },
      viewport: createViewport({
        width: 400,
        height: 300,
        center: { x: 100, y: 0 },
        zoom: 1
      })
    })
    engine.pick({ x: 0, y: 0 })
    const edge = snapshot!.edges[0]
    expect(edge.route).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: -80 },
      { x: 200, y: 0 }
    ])
    const geometry = resolveEdgeGeometries(snapshot!).get(edge.key)!
    expect(geometry.kind).toBe('polyline')
    // The elbow at world (100, -80) is screen (200, 70) and hits the edge;
    // the straight midpoint no longer does.
    expect(engine.pick({ x: 200, y: 71 })).toMatchObject({ type: 'edge' })
    expect(engine.pick({ x: 200, y: 150 })?.type).not.toBe('edge')
    engine.destroy()
  })
})

describe('diagram tools lifecycle', () => {
  it('installs and removes its overlay and listeners', () => {
    const engine = createGraphEngine({ graph: { nodes: [{ id: 'a' }] } })
    const listeners = new Map<string, number>()
    const container = {
      style: { position: '' },
      addEventListener: (type: string) =>
        listeners.set(type, (listeners.get(type) ?? 0) + 1),
      removeEventListener: (type: string) =>
        listeners.set(type, (listeners.get(type) ?? 0) - 1),
      ownerDocument: undefined
    }
    let disposed = false
    const tools = createDiagramTools({
      renderer: {
        addLayer: (layer) => ({
          id: layer.id,
          enabled: true,
          disposed: false,
          enable() {},
          disable() {},
          dispose() {
            disposed = true
          }
        })
      },
      container: container as never
    })
    const handle = installGraphExtension(engine, tools)
    expect(listeners.get('dblclick')).toBe(1)
    expect(tools.getHandles()).toEqual([])
    expect(() => createDiagramTools({ ...({} as never) })).toThrow('addLayer')
    handle.disable()
    expect([...listeners.values()].every((count) => count === 0)).toBe(true)
    expect(disposed).toBe(true)
    engine.destroy()
  })
})
