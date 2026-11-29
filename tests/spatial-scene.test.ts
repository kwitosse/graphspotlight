import { describe, expect, it } from 'vitest'
import { createGraphStore, type GraphNode } from '@graphspotlight/core'
import {
  attributeCoordinates,
  cameraFrame,
  createSpatialScene,
  createSpatialSceneSource,
  defaultSpatialCamera,
  fitCamera,
  normalizeCamera,
  orbitCamera,
  panCamera,
  pickSpatialNode,
  presetCamera,
  projectPoint,
  projectScene,
  screenRay,
  zoomCamera,
  type SpatialCamera,
  type XyzSpatialBinding
} from '@graphspotlight/spatial'

const xyz: XyzSpatialBinding = {
  kind: 'xyz',
  units: 'm',
  coordinates: attributeCoordinates('xm', 'ym', 'zm'),
  axes: { z: { label: 'Height', unit: 'm' } }
}

function sampleStore() {
  return createGraphStore({
    nodes: [
      {
        id: 'a',
        label: 'A',
        position: { x: 10, y: 20 },
        attributes: { xm: 0, ym: 0, zm: 0, tier: 'edge' }
      },
      {
        id: 'b',
        label: 'B',
        position: { x: 50, y: 20 },
        attributes: { xm: 10, ym: 0, zm: 4, tier: 'app' }
      },
      {
        id: 'c',
        label: 'C',
        position: { x: 30, y: 60 },
        attributes: { xm: 5, ym: 8, zm: 8, tier: 'data' }
      },
      {
        id: 'missing',
        label: 'No survey',
        position: { x: 0, y: 0 },
        attributes: { tier: 'app' }
      },
      {
        id: 'broken',
        label: 'Broken',
        attributes: { xm: 'n/a', ym: 1, zm: 2, tier: 'ghost' }
      }
    ],
    edges: [
      { id: 'ab', source: 'a', target: 'b' },
      { id: 'bc', source: 'b', target: 'c', directed: true },
      { id: 'cm', source: 'c', target: 'missing' }
    ]
  })
}

const layers = {
  kind: 'layers' as const,
  layers: [
    { id: 'edge', label: 'Edge' },
    { id: 'app', label: 'Applications' },
    { id: 'data', label: 'Data' }
  ],
  layerOf: (node: GraphNode) => node.attributes.tier as string | undefined,
  spacing: 25
}

describe('spatial scene contract', () => {
  it('places intrinsic XYZ nodes, keeps provenance and reports exclusions', () => {
    const store = sampleStore()
    const scene = createSpatialScene(store.snapshot(), xyz)
    expect(scene.kind).toBe('xyz')
    expect(scene.sourceVersion).toBe(store.getVersion())
    expect(scene.nodes.map((node) => node.id)).toEqual(['a', 'b', 'c'])
    expect(scene.nodes[1]!.position).toEqual({ x: 10, y: 0, z: 4 })
    expect(scene.nodes[1]!.provenance).toEqual({
      xy: 'source-coordinates',
      z: 'source-coordinates'
    })
    expect(scene.excludedNodes).toEqual([
      {
        id: 'missing',
        key: expect.any(String),
        label: 'No survey',
        reason: 'missing-coordinates'
      },
      {
        id: 'broken',
        key: expect.any(String),
        label: 'Broken',
        reason: 'invalid-coordinates'
      }
    ])
    expect(scene.edges.map((edge) => edge.id)).toEqual(['ab', 'bc'])
    expect(scene.excludedEdgeCount).toBe(1)
    expect(scene.axes.z).toEqual({ label: 'Height', unit: 'm' })
    expect(scene.axes.x).toEqual({ label: 'X', unit: 'm' })
    expect(scene.bounds?.min).toEqual({ x: 0, y: 0, z: 0 })
    expect(scene.bounds?.max).toEqual({ x: 10, y: 8, z: 8 })
    expect(Object.isFrozen(scene.nodes)).toBe(true)
  })

  it('stacks named layers over unchanged 2D positions', () => {
    const store = sampleStore()
    const before = store.getNodes().map((node) => node.position)
    const scene = createSpatialScene(store.snapshot(), layers)
    expect(scene.kind).toBe('layers')
    expect(
      scene.layers.map((layer) => [layer.id, layer.z, layer.nodeCount])
    ).toEqual([
      ['edge', 0, 1],
      ['app', 25, 2],
      ['data', 50, 1]
    ])
    const c = scene.nodes.find((node) => node.id === 'c')!
    expect(c.position).toEqual({ x: 30, y: -60, z: 50 })
    expect(c.layerId).toBe('data')
    expect(c.provenance).toEqual({ xy: 'graph-position', z: 'layer-index' })
    expect(scene.excludedNodes.map((node) => [node.id, node.reason])).toEqual([
      ['broken', 'unknown-layer']
    ])
    expect(store.getNodes().map((node) => node.position)).toEqual(before)
  })

  it('rejects invalid bindings instead of guessing depth', () => {
    const snapshot = sampleStore().snapshot()
    expect(() => createSpatialScene(snapshot, { ...xyz, units: ' ' })).toThrow(
      /units/
    )
    expect(() =>
      createSpatialScene(snapshot, {
        ...layers,
        layers: [
          { id: 'x', label: 'X' },
          { id: 'x', label: 'Y' }
        ]
      })
    ).toThrow(/not unique/)
    expect(() =>
      createSpatialScene(snapshot, { ...layers, spacing: 0 })
    ).toThrow(/spacing/)
    expect(() =>
      createSpatialScene(snapshot, { ...layers, layers: [] })
    ).toThrow(/at least one/)
  })

  it('reports missing graph positions in layer mode', () => {
    const store = createGraphStore({
      nodes: [{ id: 'n', attributes: { tier: 'edge' } }]
    })
    const scene = createSpatialScene(store.snapshot(), layers)
    expect(scene.excludedNodes[0]!.reason).toBe('missing-graph-position')
    expect(scene.bounds).toBeNull()
  })
})

describe('spatial scene source', () => {
  it('rebuilds lazily per graph version, coalesces notifications and never writes', async () => {
    const store = sampleStore()
    const source = createSpatialSceneSource(store, xyz)
    const first = source.getScene()
    expect(source.getScene()).toBe(first)
    const seen: number[] = []
    source.subscribe((scene) => seen.push(scene.sourceVersion))
    store.updateNodeAttributes('b', { zm: 6 })
    store.updateNodeAttributes('c', { zm: 9 })
    await Promise.resolve()
    expect(seen).toEqual([store.getVersion()])
    expect(
      source.getScene().nodes.find((node) => node.id === 'b')!.position.z
    ).toBe(6)

    const versionBefore = store.getVersion()
    source.setBinding(layers)
    await Promise.resolve()
    expect(source.getScene().kind).toBe('layers')
    expect(store.getVersion()).toBe(versionBefore)

    source.dispose()
    store.updateNodeAttributes('b', { zm: 1 })
    await Promise.resolve()
    expect(seen).toHaveLength(2)
    expect(() => source.getScene()).toThrow(/disposed/)
  })
})

describe('spatial camera and picking', () => {
  const viewport = { width: 800, height: 600 }

  it('normalizes and clamps camera values', () => {
    const camera = normalizeCamera({
      ...defaultSpatialCamera,
      pitch: 3,
      yaw: 7
    })
    expect(camera.pitch).toBeCloseTo((89 * Math.PI) / 180)
    expect(camera.yaw).toBeCloseTo(7 - 2 * Math.PI)
    expect(() =>
      normalizeCamera({ ...defaultSpatialCamera, distance: NaN })
    ).toThrow()
    expect(() =>
      normalizeCamera({ ...defaultSpatialCamera, fovY: 0 })
    ).toThrow()
  })

  it('projects the target to the viewport center and inverts through screenRay', () => {
    for (const projection of ['orthographic', 'perspective'] as const) {
      const camera: SpatialCamera = {
        ...defaultSpatialCamera,
        projection,
        target: { x: 3, y: 4, z: 5 },
        distance: 50
      }
      const frame = cameraFrame(camera, viewport)
      const center = projectPoint(frame, camera.target)
      expect(center.x).toBeCloseTo(400)
      expect(center.y).toBeCloseTo(300)
      expect(center.depth).toBeCloseTo(50)
      const world = { x: 7, y: -2, z: 9 }
      const screen = projectPoint(frame, world)
      const ray = screenRay(frame, screen)
      // the world point lies on the ray
      const t =
        (world.x - ray.origin.x) * ray.direction.x +
        (world.y - ray.origin.y) * ray.direction.y +
        (world.z - ray.origin.z) * ray.direction.z
      expect(ray.origin.x + ray.direction.x * t).toBeCloseTo(world.x)
      expect(ray.origin.y + ray.direction.y * t).toBeCloseTo(world.y)
      expect(ray.origin.z + ray.direction.z * t).toBeCloseTo(world.z)
    }
  })

  it('top view keeps 2D orientation: +X right, +Y up on screen', () => {
    const camera = presetCamera(
      { ...defaultSpatialCamera, distance: 10 },
      'top'
    )
    const frame = cameraFrame(camera, viewport)
    const origin = projectPoint(frame, { x: 0, y: 0, z: 0 })
    const right = projectPoint(frame, { x: 1, y: 0, z: 0 })
    const north = projectPoint(frame, { x: 0, y: 1, z: 0 })
    expect(right.x).toBeGreaterThan(origin.x)
    expect(Math.abs(right.y - origin.y)).toBeLessThan(1e-6)
    expect(north.y).toBeLessThan(origin.y)
  })

  it('perspective hides points behind the eye', () => {
    const camera: SpatialCamera = {
      ...defaultSpatialCamera,
      projection: 'perspective',
      distance: 10
    }
    const frame = cameraFrame(camera, viewport)
    const behind = projectPoint(frame, {
      x: frame.eye.x * 2,
      y: frame.eye.y * 2,
      z: frame.eye.z * 2
    })
    expect(behind.visible).toBe(false)
  })

  it('fits all nodes inside the viewport for both projections', () => {
    const scene = createSpatialScene(sampleStore().snapshot(), xyz)
    for (const projection of ['orthographic', 'perspective'] as const) {
      const camera = fitCamera(
        { ...defaultSpatialCamera, projection },
        scene.bounds,
        viewport
      )
      const projected = projectScene(scene, camera, viewport)
      for (const node of projected.nodes) {
        expect(node.visible).toBe(true)
        expect(node.x).toBeGreaterThan(0)
        expect(node.x).toBeLessThan(viewport.width)
        expect(node.y).toBeGreaterThan(0)
        expect(node.y).toBeLessThan(viewport.height)
      }
    }
  })

  it('orbit, pan and zoom return new cameras without mutating the input', () => {
    const camera = normalizeCamera({ ...defaultSpatialCamera })
    const orbited = orbitCamera(camera, 0.1, 0.2)
    expect(orbited.yaw).toBeCloseTo(camera.yaw + 0.1)
    expect(zoomCamera(camera, 2).distance).toBeCloseTo(camera.distance / 2)
    const panned = panCamera(camera, viewport, 100, 0)
    const before = projectPoint(cameraFrame(camera, viewport), {
      x: 0,
      y: 0,
      z: 0
    })
    const after = projectPoint(cameraFrame(panned, viewport), {
      x: 0,
      y: 0,
      z: 0
    })
    expect(after.x - before.x).toBeCloseTo(100)
    expect(after.y).toBeCloseTo(before.y)
    expect(camera).toEqual(normalizeCamera({ ...defaultSpatialCamera }))
    expect(() => zoomCamera(camera, 0)).toThrow()
  })

  it('picks the front-most drawn node and nothing in empty space', () => {
    const store = createGraphStore({
      nodes: [
        { id: 'back', attributes: { xm: 0, ym: 0, zm: 0 } },
        { id: 'front', attributes: { xm: 0, ym: 0, zm: 10 } },
        { id: 'side', attributes: { xm: 30, ym: 0, zm: 0 } }
      ]
    })
    const scene = createSpatialScene(store.snapshot(), xyz)
    // Looking straight down: front (z=10) occludes back (z=0).
    const camera = presetCamera(
      fitCamera(defaultSpatialCamera, scene.bounds, viewport),
      'top'
    )
    const projected = projectScene(scene, camera, viewport)
    const front = projected.byKey.get(scene.nodes[1]!.key)!
    const hit = pickSpatialNode(projected, { x: front.x + 2, y: front.y })
    expect(hit?.id).toBe('front')
    expect(hit?.worldPoint).toEqual({ x: 0, y: 0, z: 10 })
    expect(projected.nodes.at(-1)!.node.id).toBe('front')
    expect(pickSpatialNode(projected, { x: 5, y: 5 })).toBeNull()
  })
})
