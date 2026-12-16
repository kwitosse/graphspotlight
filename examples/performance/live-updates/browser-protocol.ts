import type { LiveEvent, LiveSnapshot } from './buffer.js'
import { liveFixtureProfile } from './fixture.js'

export const browserProfile = {
  stationCount: 48,
  tickMs: 48,
  ticks: 30,
  normalSamples: liveFixtureProfile.normalSamples,
  spikeSamples: liveFixtureProfile.spikeSamples,
  spikeEvery: liveFixtureProfile.spikeEvery,
  spikeOffset: liveFixtureProfile.spikeOffset,
  seed: liveFixtureProfile.seed,
  gapTick: 0,
  retireTick: 25,
  snapshotDelayMs: 25,
  maxInFlight: 3,
  capacity: 40,
  eventsPerStep: 12
} as const

export type SourceCommand =
  | { type: 'start' | 'ack' }
  | { type: 'snapshot'; id: number }
  | { type: 'cancel-snapshot'; id: number }

export type SourceMessage =
  | {
      type: 'delta'
      tick: number
      produced: number
      producedAt: number
      events: LiveEvent[]
    }
  | { type: 'snapshot'; id: number; snapshot: LiveSnapshot }
  | {
      type: 'complete'
      finalCursor: number
      reference: LiveSnapshot['graph']
      producedTicks: number
      transportSkips: number
    }
