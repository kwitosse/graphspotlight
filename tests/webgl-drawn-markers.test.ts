import { expect, it } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createViewport,
  GRAPHORA_STYLE_ATTRIBUTE as STYLE,
  resolveEdgeGeometries,
  resolveEdgeMarkerGeometries,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import { markerTriangles } from '@graphspotlight/renderer/internal'
import { createColorResolver } from '../packages/renderer-webgl/src/color.js'
import {
  EDGE_INSTANCE_FLOATS,
  WorldScene
} from '../packages/renderer-webgl/src/world-scene.js'

function snapshotAt(zoom: number, marker: unknown): RenderSnapshot {
  let last: RenderSnapshot | undefined
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 170, y: 90 } }
      ],
      edges: [
        {
          id: 'e',
          source: 'a',
          target: 'b',
          attributes: { [STYLE]: { startMarker: marker, endMarker: marker } }
        }
      ]
    } as never,
    viewport: createViewport({ width: 400, height: 300, zoom }),
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      render: (snapshot) => {
        last = snapshot
      },
      pick: () => null
    }
  })
  engine.render()
  engine.destroy()
  return last!
}

/** The same steps as the vertex shader. */
function trianglesOf(scene: WorldScene, zoom: number): number[] {
  const data = new Float32Array(scene.edges.slice().buffer)
  const out: number[] = []
  for (let at = 0; at < data.length; at += EDGE_INSTANCE_FLOATS) {
    const [x, y, angle, first, size, kind] = data.subarray(at)
    if (kind >= 0) continue
    const second = -1 - kind
    const bytes = [first, second].flatMap((value) => [
      (value >> 16) & 255,
      (value >> 8) & 255,
      value & 255
    ])
    const [backX, backY] = [Math.cos(angle), Math.sin(angle)]
    for (let corner = 0; corner < 6; corner += 2) {
      const back = ((bytes[corner] - 128) / 127) * size
      const side = ((bytes[corner + 1] - 128) / 127) * size
      out.push(
        x * zoom - backX * back - backY * side,
        y * zoom - backY * back + backX * side
      )
    }
  }
  return out
}

it.each([
  { shape: 'open-arrow' },
  { shape: 'triangle', hollow: true },
  { shape: 'crow-zero-or-many' },
  { shape: 'bar', size: 10 },
  {
    points: [
      [0, 0],
      [1, 0.5],
      [0.5, 0],
      [1, -0.5]
    ],
    size: 18
  }
])('writes $shape as Canvas draws it, for every zoom', (marker) => {
  const scenes = [1, 2].map((zoom) => {
    const snapshot = snapshotAt(zoom, marker)
    const scene = new WorldScene(snapshot, createColorResolver(undefined))
    return { snapshot, scene, zoom }
  })
  for (const { snapshot, scene, zoom } of scenes) {
    const [edge] = snapshot.edges
    const geometry = resolveEdgeGeometries(snapshot).get(edge.key)!
    const expected = resolveEdgeMarkerGeometries(edge, geometry).flatMap(
      (drawn) =>
        drawn.kind === 'path'
          ? markerTriangles(drawn).map(
              (value, index) => value - (index % 2 === 0 ? 200 : 150)
            )
          : []
    )
    const written = trianglesOf(scene, zoom)
    if (marker.shape === 'bar') {
      // A tick of 10 pixels and its two ends, 1.5 pixels wide, at each node.
      expect(written).toHaveLength(24)
      continue
    }
    expect(written).toHaveLength(expected.length)
    written.forEach((value, index) =>
      expect(Math.abs(value - expected[index])).toBeLessThan(0.2)
    )
  }
  // Nothing has to be written again after a zoom.
  const [near, far] = scenes.map(({ scene }) =>
    [...new Float32Array(scene.edges.slice().buffer)].filter(
      (_, index) => index % EDGE_INSTANCE_FLOATS < 3
    )
  )
  near.forEach((value, index) => expect(value).toBeCloseTo(far[index], 3))
})
