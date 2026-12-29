import { expect, it } from 'vitest'
import {
  createFlowEdgeVisual,
  createGradientEdgeVisual,
  createRoadEdgeVisual,
  createTaperedEdgeVisual,
  createViewport,
  resolveEdgeGeometries,
  type CanvasEdgeVisual,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import { edgeDrawerOf } from '@graphspotlight/renderer/internal'
import { createGraphEngine } from '@graphspotlight/engine'
import { createColorResolver } from '../packages/renderer-webgl/src/color.js'
import {
  createMarkWriter,
  type MarkSink
} from '../packages/renderer-webgl/src/edge-marks.js'

type Stroke = Parameters<MarkSink['stroke']>

function strokesOf(visual: CanvasEdgeVisual, timeMs = 0): Stroke[] {
  let snapshot: RenderSnapshot | undefined
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', position: { x: -100, y: 0 } },
        { id: 'b', position: { x: 100, y: 0 } }
      ],
      edges: [{ id: 'e', source: 'a', target: 'b' }]
    },
    viewport: createViewport({ width: 400, height: 300 }),
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      render: (next) => {
        snapshot = next
      },
      pick: () => null
    }
  })
  engine.render()
  engine.destroy()
  const [edge] = snapshot!.edges
  const strokes: Stroke[] = []
  const write = createMarkWriter(createColorResolver())
  const { marks } = edgeDrawerOf(visual)!.draw(
    {
      edge,
      snapshot: snapshot!,
      geometry: resolveEdgeGeometries(snapshot!).get(edge.key)!,
      invalidate() {}
    },
    timeMs
  )
  for (const mark of marks)
    write({ stroke: (...stroke) => strokes.push(stroke), circle() {} }, mark)
  return strokes
}

it('takes dashes apart, and they run from the source to the target', () => {
  const dashesAt = (timeMs: number) =>
    strokesOf(createFlowEdgeVisual({ color: '#ff0000', speed: 40 }), timeMs)
      .slice(1)
      .map(([x0, , x1]) => [x0, x1])
  const still = dashesAt(0)
  expect(still.length).toBeGreaterThan(5)
  const [, second] = still
  expect(dashesAt(50)).toContainEqual([
    expect.closeTo(second[0] + 2, 5),
    expect.closeTo(second[1] + 2, 5)
  ])
})

it('makes a tapered line thinner towards the target, without gaps', () => {
  const strokes = strokesOf(createTaperedEdgeVisual({ width: 8 }))
  const widths = strokes.map(([, , , , width]) => width)
  expect(widths[0]).toBeGreaterThan(7)
  expect(widths[widths.length - 1]).toBeLessThan(1.5)
  expect(widths).toEqual([...widths].sort((a, b) => b - a))
  for (let index = 1; index < strokes.length; index++)
    expect(strokes[index].slice(0, 2)).toEqual(strokes[index - 1].slice(2, 4))
})

it('blends from one color to the other', () => {
  const colors = strokesOf(
    createGradientEdgeVisual({ from: '#ff0000', to: '#0000ff' })
  ).map((stroke) => stroke[9])
  expect(colors[0][0]).toBeGreaterThan(0.9)
  expect(colors[colors.length - 1][2]).toBeGreaterThan(0.9)
})

it('limits the dashes of a very long edge', () => {
  const visual = createRoadEdgeVisual({ centerLine: '#ffffff' })
  const write = createMarkWriter(createColorResolver())
  let count = 0
  write(
    { stroke: () => count++, circle() {} },
    {
      trace(path) {
        path.moveTo(0, 0)
        path.lineTo(1_000_000, 0)
      },
      stroke: '#ffffff',
      dash: [8, 7]
    }
  )
  expect(count).toBeLessThanOrEqual(1_024)
  expect(edgeDrawerOf(visual)!.animated).toBe(false)
})
