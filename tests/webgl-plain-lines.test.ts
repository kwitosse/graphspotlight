import { describe, expect, it } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createViewport,
  GRAPHORA_STYLE_ATTRIBUTE as STYLE,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import { createColorResolver } from '../packages/renderer-webgl/src/color.js'
import {
  EDGE_INSTANCE_FLOATS,
  WorldScene,
  type ScenePictures
} from '../packages/renderer-webgl/src/world-scene.js'

const COUNT = 1_200
const nodeStyles = [{}, {}, {}, { shape: 'square' }, { radius: 40 }]
const edgeStyles = [
  {},
  {},
  { arrow: { end: false } },
  { stroke: '#ff000080', strokeWidth: 3, arrow: { end: false } },
  { opacity: 0.4 },
  { visible: false },
  { strokeWidth: 0 },
  { shape: 'curve' },
  { haloWidth: 2 },
  { startMarker: { shape: 'circle', size: 7 } },
  { strokeDash: [4, 2], arrow: { end: false } }
]

function snapshotOf(): RenderSnapshot {
  let last: RenderSnapshot | undefined
  const engine = createGraphEngine({
    graph: {
      nodes: Array.from({ length: COUNT }, (_, id) => ({
        id,
        // Some nodes cover each other, and some are at the same place.
        position: { x: ((id * 37) % 101) * 9.7, y: ((id * 53) % 89) * 7.3 },
        attributes: { [STYLE]: nodeStyles[id % nodeStyles.length] }
      })),
      edges: Array.from({ length: COUNT * 2 }, (_, index) => ({
        id: index,
        source: index % 90 === 7 ? 7 : index % COUNT,
        // With a few parallel edges.
        target:
          index % 50 === 0
            ? (index * 7) % 20
            : (index * 7 + Math.floor(index / COUNT) * 3) % COUNT,
        directed: index % 3 > 0,
        attributes: { [STYLE]: edgeStyles[index % edgeStyles.length] }
      }))
    } as never,
    viewport: createViewport({
      width: 400,
      height: 300,
      center: { x: 310, y: -45 },
      zoom: 0.7
    }),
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

/** Without pictures, but this way every edge gets its shape on screen first. */
const NO_PICTURES: ScenePictures = {
  accepts: () => true,
  partsOf: () => undefined,
  patternOf: () => undefined,
  drawingOf: () => undefined,
  show: () => {},
  time: 0,
  dashes: true
}

describe('plain lines of a large WebGL scene', () => {
  it.each([true, false])(
    'are the same without their shape on screen (arrows: %s)',
    (arrows) => {
      const snapshot = snapshotOf()
      const drawn = {
        ...snapshot,
        displayDetail: { ...snapshot.displayDetail, arrows }
      } as RenderSnapshot
      const colors = createColorResolver(undefined)
      const [scene, expected] = [undefined, NO_PICTURES].map(
        (pictures) => new WorldScene(drawn, colors, null, pictures)
      )
      expect(scene.edgeCount).toBe(expected.edgeCount)
      expect(scene.edgeCount).toBeGreaterThan(COUNT)
      const read = ({ edges, edgeCount }: WorldScene) => ({
        floats: new Float32Array(edges.slice().buffer),
        bits: new Uint32Array(edges.slice().buffer),
        edgeCount
      })
      const a = read(scene),
        b = read(expected)
      let furthest = 0
      const others: number[] = []
      for (let at = 0; at < a.floats.length; at++)
        if (at % EDGE_INSTANCE_FLOATS < 4)
          furthest = Math.max(furthest, Math.abs(a.floats[at] - b.floats[at]))
        else if (a.bits[at] !== b.bits[at]) others.push(at)
      expect(others).toEqual([])
      expect(furthest).toBeLessThan(1e-3)
    }
  )
})
