import {
  browserProfile as profile,
  type SourceCommand,
  type SourceMessage
} from './browser-protocol.js'
import { createLiveFixture } from './fixture.js'
import { reference } from './reference.js'

const authority = createLiveFixture(profile.stationCount, profile.retireTick)
const oracle = reference(authority.snapshot().graph)
const send = (message: SourceMessage) => globalThis.postMessage(message)
let tick = 0
let started = false
let inFlight = 0
let transportSkips = 0
let pendingSnapshot:
  { id: number; timer: ReturnType<typeof setTimeout> } | undefined

globalThis.onmessage = ({ data }: MessageEvent<SourceCommand>) => {
  if (data.type === 'snapshot') {
    if (pendingSnapshot) clearTimeout(pendingSnapshot.timer)
    const snapshot = authority.snapshot()
    const timer = setTimeout(() => {
      pendingSnapshot = undefined
      send({ type: 'snapshot', id: data.id, snapshot })
    }, profile.snapshotDelayMs)
    pendingSnapshot = { id: data.id, timer }
    return
  }
  if (data.type === 'cancel-snapshot') {
    if (data.id === pendingSnapshot?.id) {
      clearTimeout(pendingSnapshot.timer)
      pendingSnapshot = undefined
    }
    return
  }
  if (data.type === 'ack') {
    inFlight--
    return
  }
  if (started) return
  started = true
  const timer = setInterval(() => {
    const producedAt = performance.timeOrigin + performance.now()
    const events = [...authority.nextTick()]
    for (const event of events) oracle.apply(event)
    if (inFlight >= profile.maxInFlight) {
      // Keep producing and record transport loss. A later packet exposes the gap.
      transportSkips++
    } else {
      inFlight++
      send({
        type: 'delta',
        tick,
        produced: events.length,
        producedAt,
        events: tick === profile.gapTick ? events.slice(1) : events
      })
    }
    if (++tick === profile.ticks) {
      clearInterval(timer)
      send({
        type: 'complete',
        finalCursor: authority.snapshot().cursor,
        reference: oracle.graph(),
        producedTicks: tick,
        transportSkips
      })
    }
  }, profile.tickMs)
}
