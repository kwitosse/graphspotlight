import {
  inWindow,
  type Connection,
  type Health,
  type Metrics,
  type ServiceMap,
  type TimeWindow
} from './service-map'

/** From this share of its capacity on, a connection counts as busy. */
export const busyLoad = 0.8

/** Calls per minute each connection can handle, keyed by connection ID. */
export type Capacities = ReadonlyMap<string, number>

export interface Load {
  /** Calls per minute at the chosen traffic. */
  readonly calls: number
  readonly capacity: number
  /** 1 is full. Above 1, more calls arrive than the connection can handle. */
  readonly share: number
}

/**
 * Traces do not say how much a connection can handle. Without a known value,
 * assume twice the busiest window, so today's peak fills half the pipe.
 */
export function assumeCapacities(
  map: ServiceMap,
  windows: readonly TimeWindow[],
  known: Readonly<Record<string, number>> = {}
): Map<string, number> {
  return new Map(
    map.connections.map(({ id }) => {
      const calls = map.calls.get(id) ?? []
      const peak = Math.max(
        ...windows.map((window) => {
          const minutes = (window.end - window.start) / 60_000
          const inside = calls.filter(({ trace }) => inWindow(trace, window))
          return inside.length / minutes
        })
      )
      return [id, known[id] ?? Math.max(1, Math.round(peak * 2))]
    })
  )
}

/** The load if all traffic grows or shrinks by the same factor. */
export function computeLoads(
  connections: readonly Connection[],
  metrics: ReadonlyMap<string, Metrics>,
  capacities: Capacities,
  traffic: number
): Map<string, Load> {
  return new Map(
    connections.map(({ id }) => {
      const calls = (metrics.get(id)?.perMinute ?? 0) * traffic
      const capacity = capacities.get(id) ?? 1
      return [id, { calls, capacity, share: calls / capacity }]
    })
  )
}

export function loadHealth(share: number): Health {
  return share > 1 ? 'failing' : share >= busyLoad ? 'slow' : 'healthy'
}
