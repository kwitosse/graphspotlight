import { createFeed } from '../../tutorials/live-status-graph/src/feed'
import type {
  OpenStream,
  Stream
} from '../../tutorials/live-status-graph/src/live'
import {
  randomChange,
  sample
} from '../../tutorials/live-status-graph/src/sample'

const CONNECTING = 0
const OPEN = 1
const CLOSED = 2

const feed = createFeed(sample)
const streams = new Set<SimulatedEventSource>()
let online = true

/** Behaves like EventSource, but reads the feed in this page. */
class SimulatedEventSource implements Stream {
  readyState = CONNECTING
  private listeners = new Map<string, (event: MessageEvent<string>) => void>()
  private stop: (() => void) | undefined

  constructor(private lastId: string) {
    streams.add(this)
    if (online) this.connect()
  }

  addEventListener(
    type: string,
    listener: (event: MessageEvent<string>) => void
  ) {
    this.listeners.set(type, listener)
  }

  private emit(type: string, data: unknown = null, lastEventId = '') {
    this.listeners.get(type)?.(
      new MessageEvent(type, { data: JSON.stringify(data), lastEventId })
    )
  }

  connect() {
    // Like a real connection, it opens after the listeners are in place.
    setTimeout(() => {
      if (!online || this.readyState !== CONNECTING) return
      this.readyState = OPEN
      const unsubscribe = feed.subscribe(this.lastId, (type, data, id) => {
        this.lastId = id ?? this.lastId
        this.emit(type, data, this.lastId)
      })
      const ping = setInterval(() => this.emit('ping'), 2000)
      this.stop = () => {
        clearInterval(ping)
        unsubscribe()
      }
    })
  }

  drop() {
    this.stop?.()
    this.readyState = CONNECTING
    this.emit('error')
  }

  close() {
    this.stop?.()
    this.readyState = CLOSED
    streams.delete(this)
  }
}

export const openSimulated: OpenStream = (lastId) =>
  new SimulatedEventSource(lastId)

export function setOnline(next: boolean) {
  online = next
  for (const stream of streams) {
    if (online) stream.connect()
    else stream.drop()
  }
}

export function change() {
  feed.publish(randomChange(feed.state()))
}

/** 200 changes in one second. */
export function burst() {
  for (let i = 0; i < 200; i++) setTimeout(change, i * 5)
}
