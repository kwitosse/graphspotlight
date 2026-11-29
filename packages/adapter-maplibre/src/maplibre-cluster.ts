import type { GraphId } from '@graphspotlight/core'
import type { ScreenPoint } from '@graphspotlight/renderer'
import { canonicalLongitude } from './relationships.js'
import {
  GeoAdapterError,
  type GeoCoordinate,
  type MapLibreHost
} from './maplibre-types.js'

/**
 * Optional screen-distance clustering of geographic anchors. Presentation only:
 * source nodes, anchors, topology positions and the camera are never changed.
 */
export interface GeoClusteringOptions {
  /** CSS-pixel merge distance at the cluster zoom. Default 40, range 8–200. */
  readonly radiusPx?: number
  /** Minimum members for a cluster. Default 2, range 2–1000. */
  readonly minPoints?: number
  /**
   * Members of a cluster that cannot split by zooming (identical locations, or
   * the host's maximum zoom) are fanned out around their true location when
   * there are at most this many. 0 disables. Default 12, max 64.
   */
  readonly spiderfyMax?: number
}

export interface GeoCluster {
  /** Stable while its first member (by internal key) remains in the cluster. */
  readonly id: string
  readonly count: number
  readonly members: readonly GraphId[]
  readonly memberKeys: readonly string[]
  /** Synthetic presentation anchor: Mercator mean, dateline-safe. Never written to source. */
  readonly anchor: GeoCoordinate
  /** Members drawn individually around the anchor with an explained offset. */
  readonly spiderfied: boolean
  readonly bounds: Readonly<{
    west: number
    south: number
    east: number
    north: number
  }>
}

export interface ClusterConfig {
  radiusPx: number
  minPoints: number
  spiderfyMax: number
}

export function clusterConfig(
  value: GeoClusteringOptions | null | undefined
): ClusterConfig | null {
  if (value === null || value === undefined) return null
  if (typeof value !== 'object' || Array.isArray(value))
    throw new GeoAdapterError('options', 'clustering must be an object.')
  for (const key of Object.keys(value))
    if (!['radiusPx', 'minPoints', 'spiderfyMax'].includes(key))
      throw new GeoAdapterError('options', `Unknown clustering option: ${key}`)
  const number = (
    input: unknown,
    fallback: number,
    min: number,
    max: number,
    name: string
  ) => {
    if (input === undefined) return fallback
    if (
      typeof input !== 'number' ||
      !Number.isFinite(input) ||
      input < min ||
      input > max
    )
      throw new GeoAdapterError('options', `Invalid clustering ${name}.`)
    return input
  }
  return {
    radiusPx: number(value.radiusPx, 40, 8, 200, 'radiusPx'),
    minPoints: Math.floor(number(value.minPoints, 2, 2, 1000, 'minPoints')),
    spiderfyMax: Math.floor(number(value.spiderfyMax, 12, 0, 64, 'spiderfyMax'))
  }
}

/** Zoom steps of 0.5 with a hysteresis band, so small zoom jitter never reclusters. */
export function clusterZoom(zoom: number, previous: number | null): number {
  const step = Math.round(zoom * 2) / 2
  if (previous === null) return step
  return Math.abs(zoom - previous) <= 0.35 ? previous : step
}

export interface ClusterInput {
  readonly key: string
  readonly id: GraphId
  readonly longitude: number
  readonly latitude: number
}

export interface ClusterPlan {
  readonly clusters: readonly (GeoCluster & { readonly key: string })[]
  /** Member key -> owning cluster (only for non-spiderfied clusters). */
  readonly collapsed: ReadonlyMap<string, string>
  /** Member key -> fanned-out screen position (spiderfied clusters). */
  readonly offsets: ReadonlyMap<string, ScreenPoint>
  /** Cluster key -> projected anchor. */
  readonly anchors: ReadonlyMap<string, ScreenPoint>
}

const WORLD = 512
const mercatorY = (latitude: number) => {
  const s = Math.sin((latitude * Math.PI) / 180)
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)
}
const latitudeFromY = (y: number) =>
  (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI

/**
 * Deterministic greedy clustering in Mercator world pixels at the cluster
 * zoom: independent of panning, ordered by internal key, grid-bucketed.
 */
export function planClusters(
  points: readonly ClusterInput[],
  config: ClusterConfig,
  zoom: number,
  host: MapLibreHost,
  center: number,
  worldPolicy: 'single' | 'nearest',
  reserved: (key: string) => boolean,
  guard: () => void
): ClusterPlan {
  const scale = WORLD * 2 ** zoom,
    cell = config.radiusPx,
    sorted = [...points].sort((a, b) =>
      a.key < b.key ? -1 : a.key > b.key ? 1 : 0
    ),
    world = sorted.map((p) => ({
      p,
      x:
        ((canonicalLongitude(
          p.longitude,
          worldPolicy === 'nearest' ? center : 0
        ) +
          180) /
          360) *
        scale,
      y: mercatorY(p.latitude) * scale
    })),
    grid = new Map<string, number[]>()
  world.forEach((item, index) => {
    const id = `${Math.floor(item.x / cell)}:${Math.floor(item.y / cell)}`
    const bucket = grid.get(id)
    if (bucket) bucket.push(index)
    else grid.set(id, [index])
  })
  const assigned = new Uint8Array(world.length),
    clusters: (GeoCluster & { key: string })[] = [],
    collapsed = new Map<string, string>(),
    offsets = new Map<string, ScreenPoint>(),
    anchors = new Map<string, ScreenPoint>(),
    atMaxZoom = host.getZoom() >= host.getMaxZoom() - 1e-6
  for (let seed = 0; seed < world.length; seed++) {
    if (assigned[seed]) continue
    const origin = world[seed]!,
      cx = Math.floor(origin.x / cell),
      cy = Math.floor(origin.y / cell),
      members: number[] = []
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (const index of grid.get(`${cx + dx}:${cy + dy}`) ?? []) {
          if (assigned[index]) continue
          const other = world[index]!
          if (Math.hypot(other.x - origin.x, other.y - origin.y) <= cell)
            members.push(index)
        }
    if (members.length < config.minPoints) continue
    members.sort((a, b) => a - b)
    for (const index of members) assigned[index] = 1
    guard()
    const items = members.map((index) => world[index]!.p),
      first = items[0]!
    // Unwrap around the first member so a dateline cluster never averages through Greenwich.
    const unwrapped = items.map((item) =>
        canonicalLongitude(item.longitude, first.longitude)
      ),
      meanLongitude =
        unwrapped.reduce((sum, value) => sum + value, 0) / unwrapped.length,
      meanY =
        items.reduce((sum, item) => sum + mercatorY(item.latitude), 0) /
        items.length,
      anchor = Object.freeze({
        longitude: canonicalLongitude(meanLongitude, 0),
        latitude: latitudeFromY(meanY)
      }),
      identical = items.every(
        (item) =>
          Math.abs(item.latitude - first.latitude) < 1e-9 &&
          Math.abs(
            canonicalLongitude(item.longitude, first.longitude) -
              first.longitude
          ) < 1e-9
      ),
      spiderfied =
        config.spiderfyMax > 0 &&
        items.length <= config.spiderfyMax &&
        (identical || atMaxZoom)
    let key = JSON.stringify(['geo-cluster', first.key]),
      suffix = 0
    while (reserved(key))
      key = JSON.stringify(['geo-cluster', first.key, ++suffix])
    const projected = host.project({
      lng: canonicalLongitude(
        anchor.longitude,
        worldPolicy === 'nearest' ? center : 0
      ),
      lat: anchor.latitude
    })
    guard()
    if (!Number.isFinite(projected.x) || !Number.isFinite(projected.y))
      throw new GeoAdapterError('unsupported', 'projection-range')
    const point = Object.freeze({ x: projected.x, y: projected.y })
    anchors.set(key, point)
    if (spiderfied) {
      const ring = 18 + 3 * items.length
      items.forEach((item, index) => {
        const angle = -Math.PI / 2 + (2 * Math.PI * index) / items.length
        offsets.set(
          item.key,
          Object.freeze({
            x: point.x + ring * Math.cos(angle),
            y: point.y + ring * Math.sin(angle)
          })
        )
      })
    } else for (const item of items) collapsed.set(item.key, key)
    const west = Math.min(...unwrapped),
      east = Math.max(...unwrapped),
      latitudes = items.map((item) => item.latitude)
    clusters.push(
      Object.freeze({
        key,
        id: key,
        count: items.length,
        members: Object.freeze(items.map((item) => item.id)),
        memberKeys: Object.freeze(items.map((item) => item.key)),
        anchor,
        spiderfied,
        bounds: Object.freeze({
          west,
          east,
          south: Math.min(...latitudes),
          north: Math.max(...latitudes)
        })
      })
    )
  }
  return {
    clusters: Object.freeze(clusters),
    collapsed,
    offsets,
    anchors
  }
}

/** Visual radius grows with log2(count), bounded. */
export function clusterRadius(base: number, count: number): number {
  return Math.min(30, Math.max(base, 10) * (1 + 0.3 * Math.log2(count)))
}
