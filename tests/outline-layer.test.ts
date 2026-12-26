import { describe, expect, it } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import {
  createGraphEngine,
  createOutlineLayer,
  type GraphOutline,
  type OutlineLayerOptions
} from '@graphspotlight/engine'
import {
  screenToWorld,
  worldToScreen,
  type GraphLayerContext,
  type GraphSvgPathCommand,
  type RenderSnapshot
} from '@graphspotlight/renderer'

type Places = Record<string, readonly [number, number]>

/** An engine without a canvas, and what its layers get when it draws. */
function createDrawnGraph(graph: RawGraph) {
  let snapshot!: RenderSnapshot
  const engine = createGraphEngine({
    graph,
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      pick: () => null,
      render(next) {
        snapshot = next
      }
    }
  })
  const context = (): GraphLayerContext => {
    engine.render()
    const viewport = engine.getViewport()
    return {
      snapshot,
      viewport,
      worldToScreen: (point) => worldToScreen(viewport, point),
      screenToWorld: (point) => screenToWorld(viewport, point),
      invalidate: () => {}
    }
  }
  return { engine, context }
}

function setup(places: Places, options: OutlineLayerOptions) {
  const { engine, context } = createDrawnGraph({
    nodes: Object.entries(places).map(([id, [x, y]]) => ({
      id,
      position: { x, y },
      attributes: { 'graphora:nodeSize': { width: 40, height: 20 } }
    })),
    edges: []
  })
  const layer = createOutlineLayer(options)
  /** The corners of each closed line. */
  const rings = () => {
    const [path] = layer.svg!(context())
    if (path?.type !== 'path') return []
    const found: [number, number][][] = []
    for (const command of path.commands as readonly GraphSvgPathCommand[])
      if (command[0] === 'M') found.push([])
      else if (command[0] === 'Q') found.at(-1)!.push([command[1], command[2]])
    return found
  }
  return { engine, layer, context, rings }
}

/** Even-odd, like the fill. */
function isInside(
  rings: readonly (readonly [number, number])[][],
  [x, y]: readonly [number, number]
) {
  let inside = false
  for (const ring of rings)
    ring.forEach(([ax, ay], index) => {
      const [bx, by] = ring[(index + 1) % ring.length]!
      if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax))
        inside = !inside
    })
  return inside
}
const corners = ([x, y]: readonly [number, number]) =>
  [-1, 1].flatMap((h) =>
    [-1, 1].map((v) => [x + h * 20, y + v * 10] as [number, number])
  )

function random(seed: number) {
  let state = seed
  return () => (state = (state * 48271) % 2147483647) / 2147483647
}

describe('outline around a set of nodes', () => {
  it('encloses the set and leaves out a node between its members', () => {
    const places: Places = {
      left: [0, 0],
      right: [300, 0],
      between: [150, 0]
    }
    const { layer, rings } = setup(places, {
      id: 'pairs',
      outlines: [{ id: 'pair', nodeIds: ['left', 'right'] }]
    })
    expect(layer.id).toBe('pairs')
    const line = rings()
    expect(line).toHaveLength(1)
    for (const id of ['left', 'right'])
      for (const corner of corners(places[id]!))
        expect(isInside(line, corner)).toBe(true)
    for (const point of [...corners(places.between!), places.between!])
      expect(isInside(line, point)).toBe(false)
  })

  it('stays one line around all members in random graphs', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const next = random(seed * 7919)
      // A grid with gaps keeps nodes apart, so a way around always exists.
      const places: Places = Object.fromEntries(
        Array.from({ length: 24 }, (_, index) => [
          `n${index}`,
          [
            (index % 6) * 130 + next() * 20,
            Math.floor(index / 6) * 110 + next() * 20
          ]
        ])
      )
      const nodeIds = Object.keys(places).filter(() => next() < 0.35)
      if (nodeIds.length === 0) continue
      const line = setup(places, { outlines: [{ id: 'set', nodeIds }] }).rings()
      // Every other ring is a hole, so all members share the outermost one.
      const members = nodeIds.map((id) => places[id]!)
      const around = line.filter((ring) => isInside([ring], members[0]!))
      expect(
        around.some((ring) =>
          members.every((place) =>
            corners(place).every((corner) => isInside([ring], corner))
          )
        ),
        `seed ${seed}`
      ).toBe(true)
      for (const [id, place] of Object.entries(places))
        expect(isInside(line, place), `seed ${seed}, ${id}`).toBe(
          nodeIds.includes(id)
        )
    }
  })

  it('follows a moved node and leaves out hidden ones', () => {
    const { engine, rings, layer, context } = setup(
      { a: [0, 0], b: [100, 0] },
      { outlines: [{ id: 'set', nodeIds: ['a', 'b', 'missing'] }] }
    )
    engine.store.updateNodePositions([
      { id: 'b', position: { x: 100, y: 400 } }
    ])
    expect(isInside(rings(), [100, 400])).toBe(true)
    const [bounds] = layer.bounds!(context())
    expect(bounds!.y + bounds!.height).toBeGreaterThan(420)
    engine.setViewFilters([
      { id: 'no-b', kind: 'node-filter', predicate: ({ id }) => id !== 'b' }
    ])
    expect(isInside(rings(), [100, 400])).toBe(false)
    engine.setViewFilters([
      { id: 'none', kind: 'node-filter', predicate: () => false }
    ])
    expect(rings()).toEqual([])
    engine.destroy()
  })

  it('draws a name and a style, and reads changing sets', () => {
    let outlines: readonly GraphOutline[] = [
      {
        id: 'set',
        nodeIds: ['a'],
        label: 'Team A',
        style: { color: '#b45309', strokeDash: [4, 4] }
      }
    ]
    const { layer, context } = setup(
      { a: [0, 0], b: [200, 0] },
      { outlines: () => outlines }
    )
    const [line, , name] = layer.svg!(context())
    expect(line).toMatchObject({
      fill: 'rgba(180,83,9,0.12)',
      fillRule: 'evenodd'
    })
    expect(line).toHaveProperty('strokeDash')
    expect(name).toMatchObject({ type: 'text', text: 'Team A' })
    const { width } = layer.bounds!(context())[0]!
    outlines = [{ id: 'set', nodeIds: ['a', 'b'] }]
    expect(layer.bounds!(context())[0]!.width).toBeGreaterThan(width + 150)
  })

  it('rejects a padding that is not positive', () => {
    expect(() => createOutlineLayer({ outlines: [], padding: 0 })).toThrow(
      /padding/
    )
  })

  it('keeps its line while the camera moves and fades with its members', () => {
    const { engine, layer, context } = setup(
      { a: [0, 0], b: [200, 0] },
      { outlines: [{ id: 'pair', nodeIds: ['a', 'b'] }] }
    )
    const drawn = () => {
      const [path] = layer.svg!(context())
      if (path?.type !== 'path') throw new Error('Expected a path.')
      return path
    }
    const before = drawn()
    engine.setViewport({ zoom: 0.5 })
    expect(drawn().commands).toBe(before.commands)
    engine.setStyleRules({
      nodes: [{ id: 'dim', appearance: { node: { opacity: 0.3 } } }]
    })
    expect(drawn().commands).toBe(before.commands)
    expect(drawn().opacity).toBe(0.3)
    engine.store.updateNodePositions([{ id: 'a', position: { x: -90, y: 0 } }])
    expect(drawn().commands).not.toBe(before.commands)
    engine.destroy()
  })
})
