import { describe, expect, it } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
import {
  attributeCoordinates,
  createSpatialRenderer,
  createSpatialSceneSource
} from '@graphspotlight/spatial'

import { fakeDom } from './helpers/spatial-dom.js'

function store() {
  return createGraphStore({
    nodes: [
      {
        id: 'a',
        label: 'A',
        position: { x: 0, y: 0 },
        attributes: { x: 0, y: 0, z: 0 }
      },
      {
        id: 'b',
        label: 'B',
        position: { x: 9, y: 9 },
        attributes: { x: 10, y: 0, z: 5 }
      }
    ],
    edges: [{ id: 'ab', source: 'a', target: 'b' }]
  })
}

describe('spatial renderer lifecycle', () => {
  it('fits, follows scene updates, drops removed selections and cleans up fully', async () => {
    const dom = fakeDom()
    const graph = store()
    const source = createSpatialSceneSource(graph, {
      kind: 'xyz',
      units: 'm',
      coordinates: attributeCoordinates('x', 'y', 'z')
    })
    const selections: (string | number | null)[] = []
    const renderer = createSpatialRenderer({
      container: dom.container as unknown as HTMLElement,
      scene: source,
      onSelectionChange: (node) => selections.push(node?.id ?? null)
    })
    expect(dom.children.size).toBe(2)
    expect(renderer.getFrameStats()?.nodes).toBe(2)
    expect(renderer.canvas.width).toBe(800)
    expect(renderer.getCamera().target).toEqual({ x: 5, y: 0, z: 2.5 })

    const projected = renderer.project('b')!
    expect(renderer.pick(projected)?.id).toBe('b')
    renderer.select('b')
    expect(renderer.getSelection()?.id).toBe('b')

    const version = graph.getVersion()
    renderer.setView('top')
    renderer.fit()
    dom.flush()
    expect(graph.getVersion()).toBe(version)
    expect(graph.getNode('a')!.position).toEqual({ x: 0, y: 0 })

    graph.removeNode('b')
    await Promise.resolve()
    expect(renderer.getSelection()).toBeNull()
    expect(selections).toEqual(['b', null])
    dom.flush()
    expect(renderer.getFrameStats()?.nodes).toBe(1)

    renderer.setCamera({ yaw: 1 })
    expect(dom.frames.size).toBe(1)
    renderer.dispose()
    expect(dom.frames.size).toBe(0)
    expect(dom.children.size).toBe(0)
    expect(dom.observers.size).toBe(0)
    expect([...dom.listeners.values()].every((count) => count === 0)).toBe(true)
    expect(() => renderer.fit()).toThrow(/disposed/)
    renderer.dispose()
    source.dispose()
  })

  it('accepts a static scene and exports PNG', async () => {
    const dom = fakeDom()
    const { createSpatialScene } = await import('@graphspotlight/spatial')
    const renderer = createSpatialRenderer({
      container: dom.container as unknown as HTMLElement,
      scene: createSpatialScene(store().snapshot(), {
        kind: 'layers',
        layers: [{ id: 'one', label: 'One' }],
        layerOf: () => 'one'
      }),
      camera: { projection: 'perspective' }
    })
    expect(renderer.getScene().layers[0]!.nodeCount).toBe(2)
    expect((await renderer.exportPng()).size).toBeGreaterThan(0)
    renderer.dispose()
  })

  it('rejects an invalid initial camera without leaving DOM behind', () => {
    const dom = fakeDom()
    expect(() =>
      createSpatialRenderer({
        container: dom.container as unknown as HTMLElement,
        scene: createSpatialSceneSource(store(), {
          kind: 'xyz',
          units: 'm',
          coordinates: attributeCoordinates('x', 'y', 'z')
        }),
        camera: { distance: Number.NaN }
      })
    ).toThrow(/finite/)
    expect(dom.children.size).toBe(0)
  })
})

function stacked() {
  return createGraphStore({
    nodes: [
      { id: 'b-low', label: 'Low', attributes: { x: 0, y: 0, z: 0 } },
      { id: 'a-high', label: 'High', attributes: { x: 0, y: 0, z: 8 } },
      { id: 'c-side', label: 'Side', attributes: { x: 30, y: 0, z: 0 } }
    ]
  })
}

const xyzBinding = {
  kind: 'xyz' as const,
  units: 'm',
  coordinates: attributeCoordinates('x', 'y', 'z')
}

describe('spatial renderer interaction (#82)', () => {
  it('cycles through stacked hits on repeated clicks and announces it', () => {
    const dom = fakeDom()
    const source = createSpatialSceneSource(stacked(), xyzBinding)
    const renderer = createSpatialRenderer({
      container: dom.container as unknown as HTMLElement,
      scene: source
    })
    renderer.setView('top')
    const point = renderer.project('a-high')!
    const click = () => {
      dom.fire('pointerdown', { clientX: point.x, clientY: point.y })
      dom.fire('pointerup', { clientX: point.x, clientY: point.y })
    }
    click()
    expect(renderer.getSelection()?.id).toBe('a-high')
    const status = [...dom.children].find(
      (child) =>
        (child as { dataset: Record<string, string> }).dataset
          .graphoraSpatial === 'status'
    ) as { textContent: string }
    expect(status.textContent).toContain('1 of 2 nodes at this point')
    click()
    expect(renderer.getSelection()?.id).toBe('b-low')
    click()
    expect(renderer.getSelection()?.id).toBe('a-high')
    // A drag is a camera gesture, never a selection.
    const yaw = renderer.getCamera().yaw
    dom.fire('pointerdown', { clientX: 10, clientY: 10 })
    dom.fire('pointermove', { clientX: 60, clientY: 10 })
    dom.fire('pointerup', { clientX: 60, clientY: 10 })
    expect(renderer.getCamera().yaw).not.toBe(yaw)
    expect(renderer.getSelection()?.id).toBe('a-high')
    renderer.dispose()
  })

  it('traverses nodes by keyboard in label order and centers the selection', () => {
    const dom = fakeDom()
    const renderer = createSpatialRenderer({
      container: dom.container as unknown as HTMLElement,
      scene: createSpatialSceneSource(stacked(), xyzBinding)
    })
    const key = (k: string) => dom.fire('keydown', { key: k })
    key(']')
    expect(renderer.getSelection()?.label).toBe('High')
    key(']')
    expect(renderer.getSelection()?.label).toBe('Low')
    key('[')
    expect(renderer.getSelection()?.label).toBe('High')
    expect(key('Enter').defaultPrevented).toBe(true)
    expect(renderer.getCamera().target).toEqual({ x: 0, y: 0, z: 8 })
    // Tab is never captured: no focus trap.
    expect(key('Tab').defaultPrevented).toBe(false)
    key('Escape')
    expect(renderer.getSelection()).toBeNull()
    renderer.dispose()
  })

  it('pinch zooms without selecting and wheel can require a modifier', () => {
    const dom = fakeDom()
    const renderer = createSpatialRenderer({
      container: dom.container as unknown as HTMLElement,
      scene: createSpatialSceneSource(stacked(), xyzBinding),
      wheel: 'with-modifier'
    })
    const distance = renderer.getCamera().distance
    expect(
      dom.fire('wheel', { deltaY: 100, deltaMode: 0 }).defaultPrevented
    ).toBe(false)
    expect(renderer.getCamera().distance).toBe(distance)
    dom.fire('wheel', { deltaY: -100, deltaMode: 0, ctrlKey: true })
    const zoomed = renderer.getCamera().distance
    // One notch of a mouse wheel with Ctrl must not jump.
    expect(distance / zoomed).toBeCloseTo(Math.exp(0.25))
    // A trackpad reports a pinch to twice the size in small steps.
    for (let step = 0; step < 10; step++)
      dom.fire('wheel', {
        deltaY: -10 * Math.LN2,
        deltaMode: 0,
        ctrlKey: true
      })
    const pinched = renderer.getCamera().distance
    expect(zoomed / pinched).toBeCloseTo(2)
    const touch = { pointerType: 'touch' }
    dom.fire('pointerdown', {
      ...touch,
      pointerId: 1,
      clientX: 100,
      clientY: 100
    })
    dom.fire('pointerdown', {
      ...touch,
      pointerId: 2,
      clientX: 140,
      clientY: 100
    })
    dom.fire('pointermove', {
      ...touch,
      pointerId: 2,
      clientX: 220,
      clientY: 100
    })
    dom.fire('pointerup', {
      ...touch,
      pointerId: 2,
      clientX: 220,
      clientY: 100
    })
    dom.fire('pointerup', {
      ...touch,
      pointerId: 1,
      clientX: 100,
      clientY: 100
    })
    expect(renderer.getCamera().distance).toBeLessThan(zoomed)
    expect(renderer.getSelection()).toBeNull()
    renderer.dispose()
  })

  it('highlights by source id across scene updates', async () => {
    const dom = fakeDom()
    const graph = stacked()
    const renderer = createSpatialRenderer({
      container: dom.container as unknown as HTMLElement,
      scene: createSpatialSceneSource(graph, xyzBinding)
    })
    renderer.setHighlight(['a-high', 'missing'])
    expect(renderer.getHighlight()).toEqual(['a-high', 'missing'])
    graph.updateNodeAttributes('a-high', { z: 9 })
    await Promise.resolve()
    dom.flush()
    expect(renderer.getHighlight()).toEqual(['a-high', 'missing'])
    renderer.setHighlight(null)
    expect(renderer.getHighlight()).toBeNull()
    expect(renderer.exportMetadata()).toMatchObject({
      format: 'graphora-spatial-export',
      placedNodes: 3,
      units: 'm',
      selection: null
    })
    renderer.dispose()
  })

  it('shows a usable fallback when no canvas context exists', async () => {
    const dom = fakeDom({ noContext: true })
    const renderer = createSpatialRenderer({
      container: dom.container as unknown as HTMLElement,
      scene: createSpatialSceneSource(stacked(), xyzBinding)
    })
    expect(renderer.getCapabilities()).toMatchObject({
      available: false,
      rasterExport: false,
      svgExport: false
    })
    const fallback = [...dom.children].find(
      (child) =>
        (child as { dataset: Record<string, string> }).dataset
          .graphoraSpatial === 'fallback'
    ) as { textContent: string }
    expect(fallback.textContent).toMatch(/list or 2D view/)
    // Selection and picking still work for list-driven use.
    renderer.select('c-side')
    expect(renderer.getSelection()?.id).toBe('c-side')
    await expect(renderer.exportPng()).rejects.toThrow(/unavailable/)
    renderer.dispose()
    expect(dom.children.size).toBe(0)
  })

  it('pauses drawing on context loss and resumes on restore', async () => {
    const dom = fakeDom()
    const renderer = createSpatialRenderer({
      container: dom.container as unknown as HTMLElement,
      scene: createSpatialSceneSource(stacked(), xyzBinding)
    })
    const frame = renderer.getFrameStats()!.frame
    dom.fire('contextlost', {})
    expect(renderer.getCapabilities().available).toBe(false)
    await expect(renderer.exportPng()).rejects.toThrow(/unavailable/)
    renderer.select('c-side')
    expect(renderer.getSelection()?.id).toBe('c-side')
    dom.fire('contextrestored', {})
    dom.flush()
    expect(renderer.getCapabilities().available).toBe(true)
    expect(renderer.getFrameStats()!.frame).toBeGreaterThan(frame)
    renderer.dispose()
    expect([...dom.listeners.values()].every((count) => count === 0)).toBe(true)
  })
})
