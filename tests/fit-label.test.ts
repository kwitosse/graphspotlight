import { describe, expect, it, vi } from 'vitest'
import { createGraphEngine, type GraphEngine } from '@graphspotlight/engine'
import {
  createHierarchicalLayout,
  createForceLayout
} from '@graphspotlight/layouts'
import {
  createViewport,
  resolveRenderLabelLayouts,
  resolveRenderTheme,
  type BuiltInNodeShape,
  type NodeLabelFit,
  type RenderLabel,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import { raiseFontVersion } from '@graphspotlight/renderer/internal'

const LONG = 'General ledger of the holding company with all bookings'
let widthOfLetter = 7

/** Letters are 7 units wide, bold ones 8. */
const measure = (text: string, font: string) => ({
  width:
    Array.from(text).length * (widthOfLetter + (/^[67]00/.test(font) ? 1 : 0))
})

vi.stubGlobal('document', {
  createElement: () => ({
    getContext: () => ({
      font: '',
      direction: 'ltr',
      measureText(text: string) {
        return measure(text, this.font)
      }
    })
  })
})

const plain = { label: { fontWeight: '400', fontSize: 10, lineHeight: 12 } }

function create(
  fitLabel: boolean | NodeLabelFit,
  label = LONG,
  shape: BuiltInNodeShape = 'square'
) {
  let frame: RenderSnapshot | undefined
  const engine = createGraphEngine({
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      pick: () => null,
      render(snapshot) {
        frame = snapshot
      }
    },
    theme: { ...plain, node: { shape, fitLabel } },
    viewport: createViewport({ width: 800, height: 600 }),
    graph: {
      nodes: [
        { id: 'a', label, position: { x: 0, y: 0 } },
        { id: 'b', label: 'B', position: { x: 300, y: 0 } }
      ],
      edges: [{ source: 'a', target: 'b' }]
    }
  })
  engine.mount({} as HTMLElement)
  frames.set(engine, () => frame!)
  return engine
}

const frames = new WeakMap<GraphEngine, () => RenderSnapshot>()
function frameOf(engine: GraphEngine): RenderSnapshot {
  engine.render()
  return frames.get(engine)!()
}
const sizeOf = (engine: GraphEngine, id = 'a') =>
  frameOf(engine).nodes.find((node) => node.id === id)!.size

/** What the renderers draw at this zoom. */
function drawn(engine: GraphEngine, zoom: number) {
  engine.setViewport({ zoom })
  return resolveRenderLabelLayouts(
    frameOf(engine),
    (text: string, { style }: RenderLabel) => {
      const unit = measure(text, String(style.fontWeight)).width
      return { width: (unit * style.fontSize) / 10 }
    }
  ).labels
}

describe('nodes that fit their label', () => {
  it('grow with the text, the padding and the number of lines', () => {
    const wide = sizeOf(create({ maxWidth: 1000, padding: 0 }))
    // Bold text of a selected node has room, too.
    expect(wide.width).toBe(LONG.length * 8)
    const padded = sizeOf(create({ maxWidth: 1000, padding: { x: 20, y: 5 } }))
    expect(padded).toEqual({ width: wide.width + 40, height: wide.height + 10 })

    const wrapped = sizeOf(create({ maxWidth: 160, padding: 0 }))
    expect(wrapped.width).toBeLessThanOrEqual(160)
    expect(wrapped.height).toBeGreaterThanOrEqual(wide.height + 24)
    const cut = sizeOf(create({ maxWidth: 160, maxLines: 2, padding: 0 }))
    expect(cut.height).toBe(wide.height + 12)

    const small = create({ minWidth: 90, minHeight: 40 })
    expect(sizeOf(small, 'b')).toEqual({ width: 90, height: 40 })
  })

  it('keeps the complete text inside at every zoom', () => {
    const engine = create({ maxWidth: 160 })
    for (const zoom of [0.5, 0.77, 1, 1.9, 4]) {
      const label = drawn(engine, zoom).find(({ ownerId }) => ownerId === 'a')!
      const { lines, truncated } = label.textLayout
      expect(truncated).toBe(false)
      expect(lines.map(({ text }) => text).join(' ')).toBe(LONG)
      const { width, height } = sizeOf(engine)
      for (const line of lines) expect(line.width).toBeLessThan(width * zoom)
      expect(lines.length * 12).toBeLessThan(height)
      expect(label.style.fontSize).toBeCloseTo(10 * zoom)
    }
    // Letters of 2 pixels would only be noise.
    expect(drawn(engine, 0.2)).toEqual([])
  })

  it('does not cut or resize a node that is selected', () => {
    const engine = create(true, 'Checkout and payment service')
    const before = sizeOf(engine)
    engine.setInteractionState({ selectedNodeIds: ['a'] })
    expect(sizeOf(engine)).toEqual(before)
    const [label] = drawn(engine, 1).filter(({ ownerId }) => ownerId === 'a')
    expect(label.style.fontWeight).toBe('600')
    expect(label.textLayout.truncated).toBe(false)
  })

  it('leaves enough room in shapes with slanted and round sides', () => {
    const shapes: readonly BuiltInNodeShape[] = [
      'pill',
      'ellipse',
      'triangle',
      'pentagon',
      'hexagon',
      'octagon'
    ]
    const box = sizeOf(create({ padding: 4 }))
    for (const shape of shapes) {
      const size = sizeOf(create({ padding: 4 }, LONG, shape))
      expect(size.width).toBeGreaterThanOrEqual(box.width)
      expect(size.width).toBeLessThan(box.width * 3)
    }
    const { width, height } = sizeOf(create({ padding: 4 }, LONG, 'ellipse'))
    expect(
      Math.hypot((box.width - 8) / width, (box.height - 8) / height)
    ).toBeLessThanOrEqual(1.01)
  })

  it('gives layouts and new nodes the size', async () => {
    for (const layout of [
      createHierarchicalLayout({ direction: 'LR' }),
      createForceLayout()
    ]) {
      const engine = create({ maxWidth: 1000 })
      await engine.startLayout(layout).finished
      const [a, b] = frameOf(engine).nodes
      const apart =
        Math.abs(a.position.x - b.position.x) >=
          (a.size.width + b.size.width) / 2 ||
        Math.abs(a.position.y - b.position.y) >=
          (a.size.height + b.size.height) / 2
      expect(apart).toBe(true)
      expect(engine.getNodeSizes()).toEqual([
        { id: 'a', ...a.size },
        { id: 'b', ...b.size }
      ])
      expect(engine.createLayoutGeometry().nodes[0].size).toEqual(a.size)
    }
  })

  it('lets the size of the app and a measured size win', () => {
    const engine = create(true)
    engine.updateNodeMeasurements([{ id: 'a', width: 50, height: 20 }])
    expect(sizeOf(engine)).toEqual({ width: 50, height: 20 })
    // Such a node keeps its label below, as without the option.
    expect(frameOf(engine).labels[0].scalesWithZoom).toBeUndefined()
    engine.clearNodeMeasurements()
    expect(sizeOf(engine).width).toBeGreaterThan(50)
    engine.setTheme(plain)
    expect(engine.getNodeSizes()).toEqual([])
  })

  it('works from rules and from the data, and follows changes', () => {
    const engine = create(false, 'Ledger')
    expect(engine.getNodeSizes()).toEqual([])
    engine.setStyleRules({
      nodes: [
        {
          id: 'fit',
          when: ({ id }) => id === 'a',
          appearance: { node: { fitLabel: { padding: 0 } } }
        }
      ]
    })
    expect(engine.getNodeSizes()).toEqual([
      { id: 'a', width: 48, height: sizeOf(engine).height }
    ])
    engine.loadGraph({
      nodes: [
        { id: 'a', label: 'General ledger', position: { x: 0, y: 0 } },
        { id: 'b', label: 'B', position: { x: 300, y: 0 } }
      ]
    })
    expect(sizeOf(engine).width).toBe(14 * 8)
    engine.setStyleRules({})
    engine.store.updateNodeAttributes('b', {
      'graphora:style': { fitLabel: true }
    })
    expect(engine.getNodeSizes().map(({ id }) => id)).toEqual(['b'])
    expect(() =>
      engine.setStyleRules({
        nodes: [
          {
            id: 'wrong',
            appearance: { node: { fitLabel: { maxWidth: -1 } } }
          }
        ]
      })
    ).toThrow('Invalid fitLabel option: maxWidth.')
    expect(
      resolveRenderTheme({ node: { fitLabel: { maxLines: 0.5, padding: 3 } } })
        .node.fitLabel
    ).toEqual({ padding: 3 })
  })

  it('keeps its size when the text hides', () => {
    const engine = create(true)
    const before = sizeOf(engine)
    engine.setTheme({
      node: { shape: 'square', fitLabel: true },
      label: { ...plain.label, visible: false }
    })
    expect(sizeOf(engine)).toEqual(before)
    expect(frameOf(engine).labels).toEqual([])
  })

  it('measures again when a web font has loaded', async () => {
    const engine = create({ maxWidth: 1000, padding: 0 })
    await engine.startLayout(createHierarchicalLayout()).finished
    const before = sizeOf(engine).width
    widthOfLetter = 9
    raiseFontVersion()
    engine.invalidateRender()
    expect(sizeOf(engine).width).toBe((before / 8) * 10)
    await engine.startLayout(createHierarchicalLayout()).finished
    expect(engine.createLayoutGeometry().nodes[0].size.width).toBe(
      (before / 8) * 10
    )
    widthOfLetter = 7
  })
})
