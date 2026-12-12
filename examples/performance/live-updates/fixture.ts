import type { LiveEvent, LiveSnapshot } from './buffer.js'

type Station = LiveSnapshot['graph']['nodes'][number]
type Link = LiveSnapshot['graph']['edges'][number]

export const liveFixtureProfile = {
  stationCount: 24,
  normalSamples: 8,
  spikeSamples: 80,
  spikeEvery: 8,
  spikeOffset: 6,
  tickMs: 16,
  seed: 20260910
} as const

/** Synthetic authority. Materialize only the current graph and yield deltas one at a time. */
export function createLiveFixture(
  stationCount: number = liveFixtureProfile.stationCount,
  retireInspectionStationAt?: number
) {
  if (!Number.isSafeInteger(stationCount) || stationCount < 3)
    throw new RangeError('The live fixture requires at least three stations.')

  const stations = new Map<number, Station>()
  const links = new Map<number, Link>()
  const station = (id: number, generation: number): Station => ({
    id,
    label: `Station ${id}`,
    position: { x: (id % 8) * 56, y: Math.floor(id / 8) * 56 },
    data: { region: id % 2 ? 'south' : 'north', generation, load: 0 }
  })
  const link = (id: number, generation: number): Link => ({
    id,
    source: id,
    target: (id + 1) % stationCount,
    data: { line: `Ring ${id}`, generation, throughput: 0 }
  })

  for (let id = 0; id < stationCount; id++) {
    stations.set(id, station(id, 0))
    links.set(id, link(id, 0))
  }

  if (retireInspectionStationAt !== undefined) {
    stations.set(stationCount, {
      ...station(stationCount, 0),
      label: 'Inspection station'
    })
    links.set(stationCount, {
      ...link(stationCount, 0),
      target: Math.min(8, stationCount - 1)
    })
  }

  let sequence = 0
  let tick = 0
  let random: number = liveFixtureProfile.seed
  const lastId = stationCount - 1

  function* nextTick(): Generator<LiveEvent> {
    const { spikeEvery, spikeOffset, spikeSamples, normalSamples } =
      liveFixtureProfile
    const samples =
      tick % spikeEvery === spikeOffset ? spikeSamples : normalSamples
    for (let index = 0; index < samples; index++) {
      if (index === 4 && tick % 4 === 2) {
        // Replace a station after four samples. Removing the station also
        // removes its incoming link. Re-add both links with explicit IDs.
        links.delete(0)
        yield {
          sequence: ++sequence,
          type: 'structure',
          operation: { type: 'remove-edge', id: 0 }
        }
        links.delete(lastId)
        stations.delete(0)
        yield {
          sequence: ++sequence,
          type: 'structure',
          operation: { type: 'remove-node', id: 0 }
        }
        const replacement = station(0, tick)
        stations.set(0, replacement)
        yield {
          sequence: ++sequence,
          type: 'structure',
          operation: { type: 'add-node', node: replacement }
        }
        for (const id of [lastId, 0]) {
          const replacementLink = link(id, tick)
          links.set(id, replacementLink)
          yield {
            sequence: ++sequence,
            type: 'structure',
            operation: { type: 'add-edge', edge: replacementLink }
          }
        }
      }

      random = (Math.imul(random, 1664525) + 1013904223) >>> 0
      const value = (random >>> 8) % 101
      // Repeated samples for hot IDs plus deterministic updates across the ring.
      const id = index % 4 < 2 ? 0 : (random >>> 16) % stationCount
      const wireId = index % 4 < 2 ? String(id) : id
      if (index % 2 === 0) {
        const previous = stations.get(id)!
        stations.set(id, {
          ...previous,
          data: { ...previous.data, load: value }
        })
        yield { sequence: ++sequence, type: 'station-load', id: wireId, value }
      } else {
        const previous = links.get(id)!
        links.set(id, {
          ...previous,
          data: { ...previous.data, throughput: value }
        })
        yield {
          sequence: ++sequence,
          type: 'link-throughput',
          id: wireId,
          value
        }
      }
    }
    if (tick === retireInspectionStationAt) {
      stations.delete(stationCount)
      links.delete(stationCount)
      yield {
        sequence: ++sequence,
        type: 'structure',
        operation: { type: 'remove-node', id: stationCount }
      }
    }
    tick++
  }

  function snapshot(): LiveSnapshot {
    return {
      cursor: sequence,
      graph: { nodes: [...stations.values()], edges: [...links.values()] }
    }
  }

  return { nextTick, snapshot }
}
