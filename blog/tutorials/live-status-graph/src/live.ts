import { apply } from './feed'
import type { Change, State } from './feed'

export interface Live {
  state: State
  /** Set while the connection is lost: when the server was last heard. */
  dataFrom?: Date
}
/** The part of EventSource that we use. */
export interface Stream {
  readyState: number
  addEventListener(
    type: string,
    listener: (event: MessageEvent<string>) => void
  ): void
  close(): void
}
export type OpenStream = (lastId: string) => Stream

const CLOSED = 2 // EventSource.CLOSED
const DRAW_EVERY_MS = 250
const CHECK_EVERY_MS = 2000
const SILENCE_MS = 5000 // The server sends a ping every 2 seconds.

export function connect(open: OpenStream, show: (live: Live) => void) {
  let state: State | undefined
  let lost = false
  let lastId = ''
  let lastHeard = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  function draw() {
    timer = undefined
    if (state) show({ state, dataFrom: lost ? new Date(lastHeard) : undefined })
  }
  function update(nextState: State | undefined, nextLost: boolean) {
    if (nextState === state && nextLost === lost) return
    state = nextState
    lost = nextLost
    timer ??= setTimeout(draw, DRAW_EVERY_MS)
  }
  function start() {
    const stream = open(lastId)
    const on = (type: string, next: (data: string) => State | undefined) =>
      stream.addEventListener(type, (event) => {
        lastHeard = Date.now()
        lastId = event.lastEventId || lastId
        update(next(event.data), false)
      })
    on('snapshot', (data) => JSON.parse(data) as State)
    on('change', (data) => state && apply(state, JSON.parse(data) as Change))
    on('ping', () => state)
    stream.addEventListener('error', () => update(state, true))
    return { stream, openedAt: Date.now() }
  }

  let current = start()
  const check = setInterval(() => {
    const { stream, openedAt } = current
    const silent = Date.now() - Math.max(lastHeard, openedAt) > SILENCE_MS
    if (!silent && stream.readyState !== CLOSED) return
    update(state, true)
    stream.close()
    current = start()
  }, CHECK_EVERY_MS)

  return () => {
    clearInterval(check)
    clearTimeout(timer)
    current.stream.close()
  }
}
