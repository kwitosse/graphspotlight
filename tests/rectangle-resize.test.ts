import { expect, it, vi } from 'vitest'
import {
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  readAppNodeSize
} from '@graphspotlight/core'
import {
  createGraphEngine,
  installGraphExtension
} from '@graphspotlight/engine'
import {
  createDiagramTools,
  createEditHistory,
  type DiagramToolsController,
  type DiagramToolsOptions,
  type LegacyDiagramToolsController,
  type LegacyDiagramToolsOptions
} from '@graphspotlight/editing'
import {
  createViewport,
  worldToScreen,
  type GraphLayer,
  type RenderSnapshot
} from '@graphspotlight/renderer'

type FixtureConfig = Pick<
  DiagramToolsOptions,
  'renderer' | 'container' | 'history' | 'grid'
> & {
  onCancel: ReturnType<typeof vi.fn>
}

function fixture(
  rectangleOptions: Pick<DiagramToolsOptions, 'rectangles'> = { rectangles: {} }
) {
  return mountFixture((config) =>
    createDiagramTools({ ...config, ...rectangleOptions })
  )
}

function legacyFixture(
  resizeRectangles: LegacyDiagramToolsOptions['resizeRectangles']
) {
  return mountFixture((config) =>
    createDiagramTools({ ...config, resizeRectangles })
  )
}

function mountFixture<
  T extends DiagramToolsController | LegacyDiagramToolsController
>(create: (configuration: FixtureConfig) => T) {
  const size = { width: 200, height: 40 }
  const viewport = createViewport({ width: 800, height: 400, zoom: 2 })
  const surface = Object.assign(new EventTarget(), {
    ownerDocument: { defaultView: new EventTarget() },
    getBoundingClientRect: () => ({ left: 15, top: 20 })
  })
  let frame: RenderSnapshot
  const engine = createGraphEngine({
    viewport,
    graph: {
      nodes: [
        {
          id: 'card',
          position: { x: 10, y: 20 },
          attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: size, other: 'kept' }
        },
        { id: 'dom', position: { x: 0, y: 0 } }
      ]
    },
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      render(snapshot) {
        frame = snapshot
      },
      pick: () => null
    }
  })
  engine.updateNodeMeasurements([{ id: 'dom', width: 200, height: 40 }])
  const history = createEditHistory(engine.store)
  let overlay: GraphLayer
  const onCancel = vi.fn()
  const tools = create({
    renderer: {
      addLayer(layer) {
        overlay = layer
        return {
          id: layer.id,
          enabled: true,
          disposed: false,
          enable() {},
          disable() {},
          dispose() {}
        }
      }
    },
    history,
    container: surface as unknown as HTMLElement,
    grid: () => 10,
    onCancel
  })
  const installed = installGraphExtension(engine, tools)
  engine.setInteractionState({ selectedNodeIds: ['card', 'dom'] })
  const draw = () => {
    engine.render()
    if (overlay.type !== 'canvas') throw new Error('Expected canvas overlay')
    overlay.draw(
      new Proxy({}, { get: () => () => {} }) as CanvasRenderingContext2D,
      {
        viewport,
        snapshot: frame,
        worldToScreen: (p) => worldToScreen(viewport, p),
        screenToWorld: (p) => p,
        invalidate() {}
      }
    )
  }
  draw()
  const corner = tools.getHandles()[0]?.point ?? { x: 0, y: 0 }
  const pointer = (type: string, dx = 0, dy = 0, at = corner, buttons = 1) =>
    surface.dispatchEvent(
      Object.assign(new Event(type, { cancelable: true }), {
        pointerId: 1,
        isPrimary: true,
        button: 0,
        pointerType: 'mouse',
        buttons,
        clientX: 15 + at.x + 3 + dx,
        clientY: 20 + at.y + 2 + dy
      })
    )
  const node = () => engine.store.getNode('card')!
  const close = () => {
    installed.dispose()
    history.dispose()
    engine.destroy()
  }
  return {
    engine,
    history,
    tools,
    installed,
    surface,
    onCancel,
    pointer,
    node,
    draw,
    close
  }
}

it('previews a corner drag at zoom with grab offset, then commits size and center in one undoable step', () => {
  const f = fixture()
  expect(f.tools.getHandles().map((h) => [h.id, h.corner])).toEqual(
    ['nw', 'ne', 'se', 'sw'].map((c) => ['card', c])
  )
  const before = f.node()
  f.pointer('pointerdown')
  f.pointer('pointermove', -40, -20)
  f.draw()
  expect(f.node()).toBe(before)
  f.pointer('pointerup', -40, -20)
  expect(f.node()).toMatchObject({
    position: { x: 0, y: 15 },
    attributes: {
      'graphora:nodeSize': { width: 220, height: 50 },
      other: 'kept'
    }
  })
  expect(f.history.getState().undoCount).toBe(1)
  expect(f.history.undo().ok).toBe(true)
  expect(f.node()).toEqual(before)
  expect(f.history.redo().ok).toBe(true)
  expect(f.node().position).toEqual({ x: 0, y: 15 })
  f.close()
})

it.each([
  'pointercancel',
  'lostpointercapture',
  'Escape',
  'blur',
  'disable',
  'source-change'
])('discards the preview on %s', (reason) => {
  const f = fixture()
  f.pointer('pointerdown')
  f.pointer('pointermove', -40, -20)
  switch (reason) {
    case 'Escape':
      f.surface.ownerDocument.defaultView.dispatchEvent(
        Object.assign(new Event('keydown'), { key: 'Escape' })
      )
      break
    case 'blur':
      f.surface.ownerDocument.defaultView.dispatchEvent(new Event('blur'))
      break
    case 'disable':
      f.installed.disable()
      break
    case 'source-change':
      f.engine.store.applyBatch([
        { type: 'update-node-label', id: 'card', label: 'Newer' }
      ])
      break
    default:
      f.pointer(reason)
  }
  f.pointer('pointerup', -40, -20)
  expect(f.onCancel).toHaveBeenCalledTimes(1)
  expect(f.node()).toMatchObject({
    position: { x: 10, y: 20 },
    attributes: { 'graphora:nodeSize': { width: 200, height: 40 } }
  })
  if (reason === 'source-change') {
    expect(f.node().label).toBe('Newer')
    expect(f.onCancel).toHaveBeenCalledWith({
      kind: 'resize',
      reason: 'source-change'
    })
  }
  expect(f.history.getState().undoCount).toBe(0)
  f.close()
})

it('uses native grid, limits and source ratio from an accessible control', () => {
  const f = fixture({
    rectangles: {
      minWidth: 100,
      maxWidth: 300,
      minHeight: 10,
      maxHeight: 50,
      preserveAspectRatio: true
    }
  })
  expect(f.tools.resizeRectangle('dom', { width: 80, height: 20 })).toBe(false)
  expect(
    f.tools.resizeRectangle('card', { width: 340, height: 44 }, 'ne')
  ).toBe(true)
  expect(f.node()).toMatchObject({
    position: { x: 35, y: 15 },
    attributes: { 'graphora:nodeSize': { width: 250, height: 50 } }
  })
  expect(readAppNodeSize(f.node().attributes)).toEqual({
    width: 250,
    height: 50
  })
  expect(f.history.getState().undoCount).toBe(1)
  expect(f.history.undo().ok).toBe(true)
  expect(readAppNodeSize(f.node().attributes)).toEqual({
    width: 200,
    height: 40
  })
  expect(f.history.redo().ok).toBe(true)
  f.close()
})

it('restores eight named handles, independent side deltas, the fixed opposite side and atomic undo', () => {
  const f = legacyFixture(true)
  const handles = f.tools.getHandles()
  expect(handles.map((h) => [h.id, h.resizeHandle, h.corner])).toEqual(
    [
      'north-west',
      'north',
      'north-east',
      'east',
      'south-east',
      'south',
      'south-west',
      'west'
    ].map((name) => ['card', name, undefined])
  )
  const east = handles.find((h) => h.resizeHandle === 'east')!.point
  const before = f.node()
  f.pointer('pointerdown', 0, 0, east)
  f.pointer('pointermove', 50, 20, east)
  f.draw()
  expect(f.node()).toBe(before)
  expect(
    f.tools.getHandles().find((h) => h.resizeHandle === 'east')!.point.x
  ).toBe(east.x + 60)
  f.pointer('pointerup', 50, 20, east)
  expect(readAppNodeSize(f.node().attributes)).toEqual({
    width: 230,
    height: 40
  })
  expect(f.node().position).toEqual({ x: 25, y: 20 })
  expect(f.history.getState().undoCount).toBe(1)
  expect(f.history.undo().ok).toBe(true)
  expect(f.node()).toEqual(before)
  expect(f.history.redo().ok).toBe(true)
  expect(f.tools.resizeRectangle('dom', 'east', { x: 40, y: 0 })).toBe(false)
  expect(
    Reflect.apply(f.tools.resizeRectangle, f.tools, [
      'card',
      { width: 10, height: 10 }
    ])
  ).toBe(false)
  expect(f.tools.resizeRectangle('card', 'east', { x: 7000, y: 0 })).toBe(true)
  expect(f.tools.resizeRectangle('card', 'north', { x: 0, y: 100 })).toBe(true)
  expect(readAppNodeSize(f.node().attributes)).toEqual({
    width: 4096,
    height: 16
  })
  f.close()
})

it('honors fixed axes and optional initial ratio with named side operations', () => {
  const fixed = legacyFixture({ minWidth: 200, maxWidth: 200 })
  expect(fixed.tools.getHandles().map((h) => h.resizeHandle)).not.toContain(
    'east'
  )
  expect(fixed.tools.resizeRectangle('card', 'east', { x: 20, y: 0 })).toBe(
    false
  )
  expect(fixed.tools.resizeRectangle('card', 'south', { x: 0, y: 21 })).toBe(
    true
  )
  expect(readAppNodeSize(fixed.node().attributes)).toEqual({
    width: 200,
    height: 60
  })
  fixed.close()

  const ratio = legacyFixture({ aspectRatio: 'initial' })
  expect(ratio.tools.resizeRectangle('card', 'south', { x: 600, y: 22 })).toBe(
    true
  )
  expect(readAppNodeSize(ratio.node().attributes)).toEqual({
    width: 300,
    height: 60
  })
  expect(ratio.node().position).toEqual({ x: 10, y: 30 })
  ratio.close()
})

it('cancels legacy preview on lost mouse buttons and external record replacement', () => {
  const f = legacyFixture(true)
  const before = f.node()
  f.pointer('pointerdown')
  f.pointer('pointermove', -40, -20)
  f.pointer('pointermove', -50, -25, undefined, 0)
  expect(f.onCancel).toHaveBeenLastCalledWith({
    kind: 'resize',
    reason: 'pointer-cancel'
  })
  expect(f.node()).toBe(before)
  f.pointer('pointerdown')
  f.pointer('pointermove', -40, -20)
  f.engine.store.updateNodeAttributes('card', { newer: true })
  f.pointer('pointerup', -40, -20)
  expect(f.onCancel).toHaveBeenLastCalledWith({
    kind: 'resize',
    reason: 'graph-updated'
  })
  expect(f.history.getState().undoCount).toBe(0)
  expect(f.node()).toMatchObject({
    position: before.position,
    attributes: { ...before.attributes, newer: true }
  })
  f.close()
})

it.each([
  ['nw', 0, 10],
  ['ne', 20, 10],
  ['sw', 0, 30],
  ['se', 20, 30]
] as const)(
  'keeps the opposite corner fixed at %s after independent snapping',
  (corner, x, y) => {
    const f = fixture({
      rectangles: {
        minWidth: 100,
        maxWidth: 220,
        minHeight: 30,
        maxHeight: 100
      }
    })
    expect(
      f.tools.resizeRectangle('card', { width: 278, height: 56 }, corner)
    ).toBe(true)
    expect(f.node()).toMatchObject({
      position: { x, y },
      attributes: { 'graphora:nodeSize': { width: 220, height: 60 } }
    })
    f.close()
  }
)

it('keeps an unrelated source update independent of the resize undo entry', () => {
  const f = fixture()
  f.pointer('pointerdown')
  f.pointer('pointermove', -40, -20)
  f.engine.store.updateNodeAttributes('dom', { revision: 2 })
  f.pointer('pointerup', -40, -20)
  expect(f.history.undo().ok).toBe(true)
  expect(f.engine.store.getNode('dom')!.attributes.revision).toBe(2)
  expect(f.node().position).toEqual({ x: 10, y: 20 })
  f.close()
})

it('ignores a click without motion and an impossible ratio constraint', () => {
  const f = fixture({
    rectangles: { preserveAspectRatio: true, minWidth: 400, maxHeight: 20 }
  })
  f.pointer('pointerdown')
  f.pointer('pointerup')
  expect(f.tools.resizeRectangle('card', { width: 400, height: 20 })).toBe(
    false
  )
  expect(f.history.getState().undoCount).toBe(0)
  f.close()
})

it('rejects providing both rectangle option spellings', () => {
  expect(() =>
    Reflect.apply(createDiagramTools, undefined, [
      {
        renderer: { addLayer: vi.fn() },
        container: new EventTarget() as HTMLElement,
        rectangles: {},
        resizeRectangles: {}
      }
    ])
  ).toThrow('Supply only one')
})
