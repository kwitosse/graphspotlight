import { describe, expect, it } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createHeatLayer,
  type HeatLayerOptions
} from '@graphspotlight/layer-density'
import {
  screenToWorld,
  worldToScreen,
  type GraphLayerContext,
  type RenderSnapshot
} from '@graphspotlight/renderer'

interface Load {
  readonly load?: number
}
const graph = {
  nodes: [
    { id: 'busy', position: { x: 0, y: 0 }, data: { load: 90 } },
    { id: 'idle', position: { x: 600, y: 0 }, data: { load: 9 } },
    { id: 'unknown', position: { x: 0, y: 600 }, data: {} }
  ],
  edges: []
}
const load: HeatLayerOptions<Load>['value'] = ({ data }) => data?.load

/** An engine without a canvas, and what its layers get when it draws. */
function createDrawnGraph(graph: RawGraph<Load>) {
  let snapshot!: RenderSnapshot<Load>
  const engine = createGraphEngine<Load>({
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
  const context = (): GraphLayerContext<Load> => {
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

function setup(options: HeatLayerOptions<Load>) {
  const { engine, context } = createDrawnGraph(graph)
  const layer = createHeatLayer<Load>(options)
  /** How far each step reaches from left to right. */
  const reach = () =>
    layer.svg!(context()).map((band) => {
      if (band.type !== 'path') throw new Error('Expected a path.')
      const xs = band.commands.flatMap((command) =>
        command[0] === 'Q' ? [command[1]] : []
      )
      return [Math.min(...xs), Math.max(...xs)] as const
    })
  return { engine, layer, context, reach }
}

describe('heat layer', () => {
  it('is hot around high values and leaves out missing ones', () => {
    const { layer, context, reach } = setup({
      id: 'load',
      value: load,
      radius: 100
    })
    expect(layer.id).toBe('load')
    const steps = reach()
    expect(steps).toHaveLength(12)
    // The low value only reaches the first steps, the high one all of them.
    expect(steps[0]![1]).toBeGreaterThan(600)
    expect(steps.at(-1)![1]).toBeLessThan(50)
    steps.slice(1).forEach(([left], index) => {
      expect(left).toBeGreaterThanOrEqual(steps[index]![0])
    })
    const [area] = layer.bounds!(context())
    expect(area!.y + area!.height).toBeLessThan(200)
  })

  it('adds up the heat of close nodes and compares with a fixed maximum', () => {
    const { engine, reach } = setup({ max: 2, radius: 100, levels: 10 })
    const alone = reach().length
    engine.store.updateNodePositions([{ id: 'idle', position: { x: 0, y: 0 } }])
    expect(reach().length).toBeGreaterThan(alone)
    expect(reach()).toHaveLength(10)
  })

  it('gives the hottest spot the last color, nearly, and the chosen opacity', () => {
    const { layer, context } = setup({
      value: load,
      colors: ['#ffff00', '#ff0000'],
      opacity: 0.8
    })
    let color = [0, 0, 0]
    let covered = 0
    for (const band of layer.svg!(context())) {
      const part = band.opacity!
      const channels = band.fill!.match(/\d+/g)!.map(Number)
      color = color.map(
        (value, index) => value * (1 - part) + channels[index]! * part
      )
      covered = covered + part * (1 - covered)
    }
    expect(covered).toBeCloseTo(0.8)
    expect(color[0]! / covered).toBeCloseTo(255, -1)
    expect(color[1]! / covered).toBeLessThan(40)
  })

  it('shows nothing without heat', () => {
    const { layer, context } = setup({ value: () => 0 })
    expect(layer.svg!(context())).toEqual([])
    expect(layer.bounds!(context())).toEqual([])
  })

  it.each([
    [{ radius: 0 }, /radius/],
    [{ max: 0 }, /max/],
    [{ opacity: 2 }, /opacity/],
    [{ levels: 0 }, /levels/],
    [{ colors: ['red'] }, /hex or rgb/],
    [{ colors: [] }, /at least one color/]
  ])('rejects %o', (options, message) => {
    expect(() => createHeatLayer(options)).toThrow(message)
  })

  it('names the node with an invalid value', () => {
    const { layer, context } = setup({ value: () => -1 })
    expect(() => layer.svg!(context())).toThrow(/"busy"/)
  })

  it('keeps its areas while the camera moves', () => {
    const { engine, layer, context } = setup({ radius: 100 })
    const drawn = () => {
      const [band] = layer.svg!(context())
      if (band?.type !== 'path') throw new Error('Expected a path.')
      return band.commands
    }
    const before = drawn()
    engine.setViewport({ zoom: 0.5 })
    expect(drawn()).toBe(before)
    engine.store.updateNodePositions([{ id: 'idle', position: { x: 9, y: 9 } }])
    expect(drawn()).not.toBe(before)
    engine.destroy()
  })
})
