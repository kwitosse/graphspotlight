import { describe, expect, it } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  GRAPHORA_STYLE_ATTRIBUTE as STYLE,
  createViewport,
  type RenderSnapshot
} from '@graphspotlight/renderer'

import { createColorResolver } from '../packages/renderer-webgl/src/color.js'
import {
  SceneSample,
  visibleLength
} from '../packages/renderer-webgl/src/scene-sample.js'
import {
  EDGE_KIND,
  WorldScene
} from '../packages/renderer-webgl/src/world-scene.js'

interface Place {
  readonly x: number
  readonly y: number
}

function sceneOf(
  places: readonly Place[],
  links: readonly (readonly [number, number])[],
  shape: 'line' | 'curve' = 'line'
) {
  let last: RenderSnapshot
  const engine = createGraphEngine({
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      render: (snapshot) => (last = snapshot),
      pick: () => null
    },
    viewport: createViewport({ width: 400, height: 300 }),
    graph: {
      nodes: places.map((position, id) => ({ id, position })),
      edges: links.map(([source, target], id) => ({
        id: `e${id}`,
        source,
        target,
        attributes: {
          [STYLE]: { shape, endMarker: { shape: 'triangle' as const, size: 6 } }
        }
      }))
    }
  })
  const render = () => {
    engine.render()
    return last
  }
  const scene = new WorldScene(render(), createColorResolver(undefined))
  return { engine, scene, render }
}

const camera = { scale: 1, offsetX: 0, offsetY: 0 }
const view = { width: 400, height: 300 }

describe('sample of a WebGL scene', () => {
  it('measures the part of a line that is in view', () => {
    expect(visibleLength(10, 10, 110, 10, 400, 300)).toBeCloseTo(100)
    expect(visibleLength(-100, 50, 500, 50, 400, 300)).toBeCloseTo(400)
    expect(visibleLength(200, -50, 200, 100, 400, 300)).toBeCloseTo(100)
    expect(visibleLength(-10, 10, -10, 90, 400, 300)).toBe(0)
    expect(visibleLength(500, 10, 900, 200, 400, 300)).toBe(0)
    expect(visibleLength(40, 40, 40, 40, 400, 300)).toBeCloseTo(0)
  })

  it('leaves out nothing while all lines fit into the limit', () => {
    const { engine, scene } = sceneOf(
      [
        { x: 0, y: 10 },
        { x: 200, y: 10 }
      ],
      [[0, 1]]
    )
    const lengths = new SceneSample(scene).measure(camera, view)
    expect(lengths.total).toBeGreaterThan(100)
    expect(lengths.total).toBeLessThanOrEqual(200)
    expect(lengths.longest(1_000)).toBe(0)
    engine.destroy()
  })

  it('keeps short lines and thins out long ones to the limit', () => {
    const places: Place[] = []
    const links: [number, number][] = []
    for (let index = 0; index < 1_000; index++) {
      const long = index % 2 === 0
      const y = 1 + (index % 290)
      places.push({ x: 0, y }, { x: long ? 380 : 90, y })
      links.push([index * 2, index * 2 + 1])
    }
    const { engine, scene } = sceneOf(places, links)
    const { total, longest } = new SceneSample(scene).measure(camera, view)
    const limit = total / 2
    const kept = longest(limit)
    expect(kept).toBeGreaterThan(90)
    expect(kept).toBeLessThan(380)
    // What is drawn: all short lines, and long ones up to `kept` on average.
    const short = 500 * visibleShort(scene)
    expect(short + 500 * kept).toBeGreaterThan(limit * 0.9)
    expect(short + 500 * kept).toBeLessThan(limit * 1.1)
    // Lines this short stay, whatever the limit is.
    expect(longest(1)).toBe(8)
    engine.destroy()
  })

  it('makes nodes smaller only where they would cover everything', () => {
    const grid = (count: number) =>
      Array.from({ length: count ** 2 }, (_, index) => ({
        x: (index % count) * 10,
        y: Math.floor(index / count) * 10
      }))
    const { engine, scene } = sceneOf(grid(100), [])
    const sample = new SceneSample(scene)
    expect(sample.crowd(1, 1)).toBe(1)
    // Two pixels between nodes, so four of them are too wide.
    expect(sample.crowd(0.2, 1) * 4).toBeCloseTo(1.8, 1)
    // Not smaller than half a device pixel.
    expect(sample.crowd(0.001, 1) * 4).toBe(0.5)
    expect(sample.crowd(0.001, 2) * 4).toBe(0.25)
    engine.destroy()
  })

  it('does not let a few far nodes decide about the size', () => {
    const places = Array.from({ length: 10_000 }, (_, index) => ({
      x: index === 0 ? 1e6 : (index % 100) * 10,
      y: Math.floor(index / 100) * 10
    }))
    const { engine, scene } = sceneOf(places, [])
    expect(new SceneSample(scene).crowd(0.2, 1) * 4).toBeCloseTo(1.8, 1)
    engine.destroy()
  })
})

/** Length of the first short line, which ends at the bodies of its nodes. */
function visibleShort(scene: WorldScene): number {
  const data = new Float32Array(scene.edges.buffer, scene.edges.byteOffset)
  const lengths: number[] = []
  for (let at = 0; at < scene.edgeCount * 8; at += 8) {
    const length = Math.hypot(
      data[at + 2] - data[at],
      data[at + 3] - data[at + 1]
    )
    if (data[at + 5] < EDGE_KIND.triangle && length > 10 && length < 90)
      lengths.push(length)
  }
  return lengths[0]
}

describe('zooming a WebGL scene', () => {
  it('keeps the shape of curves until it may change', () => {
    const { engine, scene, render } = sceneOf(
      [
        { x: 0, y: 0 },
        { x: 100, y: 60 }
      ],
      [
        [0, 1],
        [1, 0]
      ],
      'curve'
    )
    const before = scene.edges.slice()
    engine.setViewport({ zoom: 1.5 })
    const zoomed = render()
    scene.update(zoomed, true, false)
    expect(scene.edges).toEqual(before)
    expect(scene.zoomDrift(zoomed.viewport)).toBeCloseTo(1.5)

    scene.update(zoomed, true)
    expect(scene.zoomDrift(zoomed.viewport)).toBe(1)
    const fresh = new WorldScene(zoomed, createColorResolver(undefined))
    expect(scene.edges.slice(0, before.length)).toEqual(
      fresh.edges.slice(0, before.length)
    )
    engine.destroy()
  })
})
