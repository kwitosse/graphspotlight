import { describe, expect, it } from 'vitest'
import {
  createGraphEngine,
  type GraphEngineOptions
} from '@graphspotlight/engine'
import {
  createViewport,
  distanceToEdgePath,
  resolveEdgeGeometries,
  resolveRenderLabelLayouts,
  type BuiltInEdgeShape,
  type GraphRenderer,
  type LabelTextMetrics,
  type PositionedRenderLabel,
  type RenderLabel,
  type RenderLabelLayoutOptions,
  type RenderSnapshot
} from '@graphspotlight/renderer'

const measure = (text: string, label: RenderLabel): LabelTextMetrics => ({
  width: text.length * label.style.fontSize * 0.55
})
const SHORT = 'pays'
const LONG = 'reports directly to'
const TEXTS = [LONG, SHORT, LONG, LONG, SHORT]

interface Scene {
  angle?: number
  length?: number
  count?: number
  texts?: readonly string[]
  zoom?: number
  shape?: BuiltInEdgeShape
  loop?: boolean
  background?: boolean
  symmetric?: boolean
  center?: { x: number; y: number }
  options?: RenderLabelLayoutOptions
}

/** Edges between two nodes, every other one reversed, and their labels. */
function layout({
  angle = 0,
  length = 220,
  count = 2,
  texts = TEXTS,
  zoom = 1,
  shape,
  loop = false,
  background = false,
  symmetric = false,
  center = { x: 0, y: 0 },
  options = {}
}: Scene) {
  const radians = (angle * Math.PI) / 180
  let snapshot: RenderSnapshot | undefined
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', position: { x: 0, y: 0 } },
        {
          id: 'b',
          position: {
            x: Math.cos(radians) * length,
            y: Math.sin(radians) * length
          }
        }
      ],
      edges: Array.from({ length: count }, (_, index) => ({
        id: `e${index}`,
        source: loop || index % 2 === 0 ? 'a' : 'b',
        target: loop || index % 2 === 1 ? 'a' : 'b',
        label: texts[index]
      }))
    },
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      render: (next: RenderSnapshot) => void (snapshot = next),
      pick: () => null,
      destroy() {}
    } as unknown as GraphRenderer,
    viewport: createViewport({ width: 1600, height: 1200, center, zoom }),
    theme: {
      node: { radius: 16 },
      ...(symmetric ? { parallelEdges: 'symmetric' } : {}),
      ...(background
        ? {
            edgeLabel: {
              backgroundFill: '#fff',
              backgroundStroke: '#888',
              backgroundPadding: 4
            }
          }
        : {})
    } as GraphEngineOptions['theme'],
    ...(shape
      ? {
          styleRules: {
            edges: [{ id: 'shape', appearance: { edge: { shape } } }]
          }
        }
      : {})
  })
  engine.render()
  const input = snapshot!
  engine.destroy()
  const labels = resolveRenderLabelLayouts(input, measure, {
    mode: 'all',
    ...options
  }).labels.filter((label) => label.ownerType === 'edge')
  return { labels, geometries: resolveEdgeGeometries(input) }
}

function box({ screenPoint, textLayout, screenExtent }: PositionedRenderLabel) {
  const { width, height } = screenExtent ?? textLayout
  return {
    left: screenPoint.x - width / 2,
    right: screenPoint.x + width / 2,
    top: screenPoint.y - height / 2,
    bottom: screenPoint.y + height / 2
  }
}

/** Names of labels that touch, at 6 CSS pixels as in automatic mode. */
function touching(labels: readonly PositionedRenderLabel[], gap = 6) {
  const boxes = labels.map(box)
  const result: string[] = []
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i],
        b = boxes[j]
      if (
        a.left < b.right + gap &&
        b.left < a.right + gap &&
        a.top < b.bottom + gap &&
        b.top < a.bottom + gap
      )
        result.push(`${i}+${j}`)
    }
  return result
}

const ANGLES = [0, 30, 45, 60, 80, 90, -30, -45, -90, 120, 135, 150, 180, -135]

describe('labels of parallel edges', () => {
  it('keeps the two labels of a pair apart at every angle', () => {
    for (const background of [false, true])
      for (const texts of [
        [SHORT, SHORT],
        [LONG, SHORT],
        [SHORT, LONG],
        [LONG, LONG]
      ])
        for (const zoom of [0.5, 1, 2])
          for (let angle = -180; angle < 180; angle += 1) {
            const { labels } = layout({ angle, texts, background, zoom })
            expect(labels).toHaveLength(2)
            expect(
              touching(labels),
              JSON.stringify({ angle, texts, background, zoom })
            ).toEqual([])
          }
  }, 60_000)

  it('keeps the labels of three to five edges apart', () => {
    for (const symmetric of [false, true])
      for (const count of [3, 4, 5])
        for (const angle of ANGLES)
          expect(
            touching(layout({ angle, count, symmetric }).labels),
            JSON.stringify({ angle, count, symmetric })
          ).toEqual([])
  })

  it('shows both labels in the default mode', () => {
    for (const angle of ANGLES)
      expect(
        layout({ angle, options: { mode: undefined } }).labels,
        String(angle)
      ).toHaveLength(2)
  })

  it('leaves each label touching its own line', () => {
    for (const count of [2, 3, 4, 5])
      for (const length of [90, 220])
        for (let angle = -180; angle < 180; angle += 5) {
          const { labels, geometries } = layout({ angle, count, length })
          for (const label of labels) {
            const geometry = geometries.get(label.ownerKey)!
            const { left, right, top, bottom } = box(label)
            let nearest = Infinity
            for (let x = 0; x <= 40; x++)
              for (const y of [0, 0.25, 0.5, 0.75, 1])
                nearest = Math.min(
                  nearest,
                  distanceToEdgePath(
                    {
                      x: left + ((right - left) * x) / 40,
                      y: top + (bottom - top) * y
                    },
                    geometry
                  )
                )
            expect(
              nearest,
              JSON.stringify({ count, angle, length, key: label.ownerKey })
            ).toBeLessThanOrEqual(6)
          }
        }
  })

  it('does not move the label of a single edge', () => {
    for (const shape of [undefined, 'curve', 'curve-horizontal'] as const)
      for (const angle of [0, 40, 85]) {
        const { labels, geometries } = layout({
          count: 1,
          angle,
          shape,
          background: true
        })
        expect(labels[0].screenPoint).toEqual(
          geometries.get(labels[0].ownerKey)!.label
        )
      }
  })

  it('moves labels without jumps while a node turns, moves away or zooms', () => {
    const steps = (
      name: string,
      scenes: Scene[],
      /** CSS pixels that a label may move in one step. */
      limit: number
    ) => {
      let previous: readonly PositionedRenderLabel[] | undefined
      for (const scene of scenes) {
        const { labels } = layout(scene)
        labels.forEach((label, index) => {
          if (!previous) return
          const before = previous[index].screenPoint
          expect(
            Math.hypot(
              label.screenPoint.x - before.x,
              label.screenPoint.y - before.y
            ),
            `${name} ${JSON.stringify(scene)}`
          ).toBeLessThan(limit)
        })
        previous = labels
      }
    }
    for (const count of [2, 3, 5]) {
      const range = (from: number, to: number, step: number) =>
        Array.from(
          { length: Math.round((to - from) / step) + 1 },
          (_, index) => from + index * step
        )
      // Halving the step halves the distance, so nothing jumps.
      for (const step of [0.5, 0.25])
        steps(
          'turn',
          range(-180, 180, step).map((angle) => ({ count, angle })),
          step * 10
        )
      for (const angle of [0, 45, 90, 100])
        steps(
          'length',
          range(34, 260, 1).map((length) => ({ count, angle, length })),
          3
        )
      for (const angle of [0, 45, 90])
        steps(
          'zoom',
          range(0.2, 2, 0.01).map((zoom) => ({ count, angle, zoom })),
          4
        )
    }
  }, 60_000)

  it('keeps labels between the nodes of a short vertical fan', () => {
    for (const count of [2, 3, 4, 5])
      for (const length of [60, 80, 120])
        for (const label of layout({ angle: 90, count, length }).labels) {
          const { left, right, top, bottom } = box(label)
          // The nodes have a radius of 16. World (0, 0) is at (800, 600).
          for (const y of [600, 600 + length])
            expect(
              Math.hypot(
                Math.max(left - 800, 0, 800 - right),
                Math.max(top - y, 0, y - bottom)
              ),
              JSON.stringify({ count, length })
            ).toBeGreaterThanOrEqual(15)
        }
  })

  it('separates pairs of side curves and stacked loops with backgrounds', () => {
    for (const background of [false, true]) {
      for (const [shape, angle] of [
        ['curve-horizontal', 0],
        ['curve-horizontal', 30],
        ['curve-vertical', 90],
        ['curve-vertical', 60]
      ] as const)
        expect(
          touching(layout({ shape, angle, background }).labels),
          `${shape} ${angle}`
        ).toEqual([])
      expect(
        touching(
          layout({ loop: true, count: background ? 3 : 4, background }).labels,
          0
        )
      ).toEqual([])
    }
  })

  it('leaves edge shapes and authored label positions alone', () => {
    const paths = [...layout({ angle: 90 }).geometries.values()]
    const controls = paths.map((path) =>
      path.kind === 'quadratic' ? path.control.x : NaN
    )
    expect(controls[0]).toBeCloseTo(822)
    expect(controls[1]).toBeCloseTo(778)
    const { labels, geometries } = layout({
      angle: 90,
      options: { edgeOrientation: 'along-path' }
    })
    for (const label of labels) {
      const middle = geometries.get(label.ownerKey)!.label
      expect(label.screenPoint.x).toBeCloseTo(middle.x)
      expect(label.screenPoint.y).toBeCloseTo(middle.y)
    }
  })
})
