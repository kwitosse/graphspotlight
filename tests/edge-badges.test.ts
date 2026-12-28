// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createEdgeBadges,
  type EdgeBadgesOptions,
  type GraphSvgPrimitive,
  type RenderSnapshot
} from '@graphspotlight/renderer'

/** A road of 400 with a bend, in a picture whose middle is (300, 200). */
function draw(options: Partial<EdgeBadgesOptions>, label?: string, zoom = 1) {
  const layer = createEdgeBadges({ badges: () => [{ text: 7 }], ...options })
  let snapshot: RenderSnapshot | undefined
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'town', position: { x: -200, y: 0 } },
        { id: 'lake', position: { x: 200, y: 0 } }
      ],
      edges: [{ id: 'road', source: 'town', target: 'lake', label }]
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
  surface.style.cssText = 'width:600px;height:400px'
  engine.mount(surface)
  engine.render()
  const context = { snapshot: snapshot!, viewport: snapshot!.viewport }
  const marks = layer.svg!(context as never)
  engine.destroy()
  surface.remove()
  return { layer, marks, context }
}
const middle = (mark: GraphSvgPrimitive) =>
  mark.type === 'rect'
    ? [mark.x + mark.width / 2, mark.y + mark.height / 2]
    : null

describe('badges on edges', () => {
  it('centers them on the line, and leaves the middle to a label', () => {
    const { marks } = draw({})
    expect(marks.map(({ type }) => type)).toEqual(['rect', 'rect', 'text'])
    expect(middle(marks[1])![0]).toBeCloseTo(300)
    expect(middle(marks[1])![1]).toBeCloseTo(200)
    expect(marks[1]).toMatchObject({ height: 16 })
    const [, moved] = draw({}, 'A road').marks
    expect(middle(moved)![0]).toBeLessThan(220)
    const [, chosen] = draw({ at: 1 }, 'A road').marks
    expect(middle(chosen)![0]).toBeGreaterThan(450)
  })

  it('puts several next to each other around the same point', () => {
    const { marks } = draw({
      badges: () => [
        { icon: 'server', color: '#123456' },
        { icon: 'M0 0H24V24H0Z', size: 16 }
      ]
    })
    const discs = marks.filter((_, index) => marks[index].type === 'rect')
    const [first, second] = [middle(discs[1])!, middle(discs[3])!]
    expect((first[0] + second[0]) / 2).toBeCloseTo(300)
    expect(second[0] - first[0]).toBeGreaterThan(15)
    // The square of 24 lies over the middle of its badge.
    const path = marks.find(({ type }) => type === 'path')
    const [[, x], [, right]] = (path as { commands: [string, number][] })
      .commands
    expect((x + right) / 2).toBeCloseTo(second[0])
  })

  it('grows with the zoom and disappears when it is tiny', () => {
    expect(draw({}, undefined, 0.5).marks[1]).toMatchObject({ height: 8 })
    expect(draw({}, undefined, 0.05).marks).toEqual([])
  })

  it('paints the same marks on the Canvas', () => {
    const { layer, context } = draw({})
    const fillText = vi.fn()
    const canvas = new Proxy(
      { fillText },
      {
        get: (known, name) =>
          name === 'fillText' ? known.fillText : () => undefined,
        set: () => true
      }
    )
    layer.draw(canvas as never, context as never)
    expect(fillText).toHaveBeenCalledOnce()
    expect(fillText.mock.calls[0].slice(0, 2)).toEqual([
      '7',
      expect.closeTo(300)
    ])
  })

  it('asks for the place of each edge, and takes another id', () => {
    const { marks, layer } = draw({ at: ({ id }) => (id === 'road' ? 0 : 1) })
    expect(middle(marks[1])![0]).toBeLessThan(150)
    expect(layer.id).toBe('edge-badges')
    const second = createEdgeBadges({ id: 'warnings', badges: () => null })
    expect(second).toMatchObject({ id: 'warnings', order: 'decoration' })
  })

  it('refuses a place outside of the line and a size of 0', () => {
    expect(() => draw({ at: 2 })).toThrow('from 0 to 1')
    expect(() => draw({ size: 0 })).toThrow('more than 0')
    expect(draw({ badges: () => null }).marks).toEqual([])
  })
})
