// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachEventRings,
  type EventMark,
  type EventRingsOptions,
  type EventRingsRenderer,
  type CanvasGraphLayer,
  type HtmlGraphLayer,
  type GraphLayer,
  type RenderSnapshot
} from '@graphspotlight/renderer'

/** Two nodes in a picture whose middle is (300, 200), and the layers of the rings. */
function snapshotAt(zoom = 1): RenderSnapshot {
  let snapshot: RenderSnapshot | undefined
  const engine = createGraphEngine({
    graph: {
      nodes: [
        {
          id: 'pump',
          position: { x: 100, y: 0 },
          attributes: { radius: 10 }
        },
        {
          id: 2,
          position: { x: 0, y: 50 },
          attributes: { radius: 10 }
        }
      ],
      edges: []
    },
    renderer: {
      mount: () => {},
      unmount: () => {},
      resize: () => {},
      render: (next) => void (snapshot = next as RenderSnapshot),
      pick: () => null,
      destroy: () => {}
    },
    viewport: {
      width: 600,
      height: 400,
      center: { x: 0, y: 0 },
      zoom,
      minZoom: 0.01,
      maxZoom: 4
    }
  })
  const surface = document.body.appendChild(document.createElement('div'))
  engine.mount(surface)
  engine.render()
  engine.destroy()
  surface.remove()
  return {
    ...snapshot!,
    nodes: snapshot!.nodes.map((node) =>
      node.id === 2
        ? { ...node, style: { ...node.style, shape: 'square' } }
        : node
    )
  }
}

function attach<Place>(options: EventRingsOptions<Place>) {
  const layers: GraphLayer[] = [],
    disposed: string[] = []
  const renderer: EventRingsRenderer = {
    addLayer(layer) {
      layers.push(layer)
      return {
        get disposed() {
          return disposed.includes(layer.id)
        },
        dispose: () => void disposed.push(layer.id)
      } as never
    }
  }
  const rings = attachEventRings<Place>(renderer, options)
  const [still, moving] = layers as [CanvasGraphLayer, HtmlGraphLayer]
  const svg = (snapshot = snapshotAt()) =>
    still.svg!({ snapshot, viewport: snapshot.viewport } as never)
  /** The HTML layer, with every animation that it starts. */
  const show = (reducedMotion = false) => {
    const root = document.createElement('div'),
      stops: (() => void)[] = [],
      animate = vi.fn((_: unknown, timing: { duration: number }) => ({
        cancel: vi.fn(),
        effect: { getTiming: () => timing, setKeyframes: vi.fn() }
      })),
      spies = [
        vi
          .spyOn(HTMLElement.prototype, 'animate')
          .mockImplementation(animate as never),
        vi.spyOn(window, 'matchMedia').mockImplementation(
          () =>
            ({
              matches: reducedMotion,
              addEventListener: () => {},
              removeEventListener: () => {}
            }) as never
        )
      ]
    document.body.append(root)
    moving.mount(root, {
      invalidate: () => {},
      onCleanup: (stop: () => void) => stops.push(stop)
    } as never)
    const leave = () => {
      stops.forEach((stop) => stop())
      root.remove()
      spies.forEach((spy) => spy.mockRestore())
    }
    return {
      leave,
      root,
      animate,
      paint: (snapshot = snapshotAt()) =>
        moving.update!(root, {
          snapshot,
          viewport: snapshot.viewport
        } as never)
    }
  }
  return { rings, disposed, svg, show, still, moving }
}

describe('event rings', () => {
  it('stand around a node or a place, also in exports', () => {
    const alarm: EventMark = { nodeId: 'pump', at: undefined }
    const place: EventMark = { at: { x: -100, y: -50 }, nodeId: undefined }
    const { svg, still, moving } = attach({
      marks: [alarm, { nodeId: '2', color: '#0a0' }, place, { nodeId: 'gone' }]
    })
    const marks = svg()
    expect(marks).toHaveLength(3)
    expect(marks[0]).toMatchObject({ type: 'ellipse', cx: 400, cy: 200 })
    expect((marks[0] as { rx: number }).rx).toBeGreaterThan(10)
    // A square node gets a square ring.
    expect(marks[1]).toMatchObject({ type: 'rect', stroke: '#0a0' })
    expect(marks[2]).toMatchObject({ type: 'ellipse', cx: 200, cy: 150 })
    // A map shows them without a list of allowed layers.
    expect(still.fitsMaps).toBe(true)
    expect(moving.fitsMaps).toBe(true)
  })

  it('asks the map where a place is', () => {
    const project = vi.fn(({ longitude }: { longitude: number }) =>
      longitude > 90 ? null : { x: longitude, y: 30 }
    )
    const { svg } = attach({
      marks: [{ at: { longitude: 20 } }, { at: { longitude: 120 } }],
      project
    })
    expect(svg()).toMatchObject([{ cx: 20, cy: 30 }])
  })

  it('waits for a map that is not ready, and passes other errors on', () => {
    const notReady = Object.assign(new Error('not current'), { kind: 'state' })
    const failing = (error: Error) =>
      attach({
        marks: [{ at: 1 }],
        project: () => {
          throw error
        }
      })
    expect(failing(notReady).svg()).toEqual([])
    expect(() => failing(new Error('broken')).svg()).toThrow('broken')
  })

  it('spread from each mark and go on while the graph moves', () => {
    const { rings, show } = attach({ marks: [{ nodeId: 'pump', spread: 30 }] })
    const { root, animate, paint, leave } = show()
    paint()
    expect(root.getAttribute('aria-hidden')).toBe('true')
    expect(animate).toHaveBeenCalledTimes(1)
    const [[, last], timing] = animate.mock.calls[0] as unknown as [
      { transform: string; opacity: number }[],
      object
    ]
    expect(last).toMatchObject({ opacity: 0 })
    expect(timing).toMatchObject({ duration: 1800, iterations: Infinity })
    paint(snapshotAt(2))
    expect(animate).toHaveBeenCalledTimes(1)

    rings.update({ marks: [{ nodeId: 'pump' }, { nodeId: 2 }] })
    paint()
    expect(root.children).toHaveLength(2)
    rings.update({ motion: 'static' })
    paint()
    expect(root.children).toHaveLength(0)
    leave()
  })

  it('stand still for people who prefer less motion', () => {
    const { svg, show } = attach({ marks: [{ nodeId: 'pump' }] })
    const { root, paint, leave } = show(true)
    paint()
    expect(root.children).toHaveLength(0)
    expect(svg()).toHaveLength(1)
    leave()
  })

  it('leave together and say what is wrong with an option', () => {
    const { rings, disposed } = attach({
      marks: [],
      id: 'alarms',
      durationMs: 2400
    })
    expect(() => rings.update({ durationMs: 0 })).toThrow('durationMs')
    rings.dispose()
    expect(disposed.sort()).toEqual(['alarms', 'alarms-motion'])
    expect(() => rings.update({ marks: [] })).toThrow('disposed')
    for (const [marks, message] of [
      [[{}], 'either a nodeId or a place'],
      [[{ nodeId: 1, at: { x: 0, y: 0 } }], 'either a nodeId or a place'],
      [[{ nodeId: 1, spread: -1 }], 'spread'],
      [[{ nodeId: 1, colour: 'red' }], 'colour'],
      ['pump', 'list']
    ] as const)
      expect(() => attach({ marks: marks as never })).toThrow(message)
  })
})
