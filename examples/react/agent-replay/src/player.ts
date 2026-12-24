import type { Timeline } from './timeline'

/** Moves through a timeline. Components read it with useSyncExternalStore. */
export interface Player {
  readonly timeline: Timeline
  at(): number
  isPlaying(): boolean
  speed(): number
  play(): void
  pause(): void
  seek(at: number): void
  setSpeed(speed: number): void
  /** Called on each frame of the playback and after each change. */
  subscribe(changed: () => void): () => void
}

export function createPlayer(timeline: Timeline, start = 0): Player {
  const listeners = new Set<() => void>()
  let at = start
  let playing = false
  let speed = 1
  let frame = 0
  let last = 0
  const report = () => listeners.forEach((changed) => changed())

  function tick(now: number) {
    // A tab in the background gets no frames. It continues where it was.
    at += Math.min(100, now - last) * speed
    last = now
    if (at >= timeline.length) {
      at = timeline.length
      playing = false
    } else frame = requestAnimationFrame(tick)
    report()
  }
  function pause() {
    cancelAnimationFrame(frame)
    if (!playing) return
    playing = false
    report()
  }
  return {
    timeline,
    at: () => at,
    isPlaying: () => playing,
    speed: () => speed,
    play() {
      if (playing) return
      if (at >= timeline.length) at = 0
      playing = true
      last = performance.now()
      frame = requestAnimationFrame(tick)
      report()
    },
    pause,
    seek(next) {
      at = Math.min(timeline.length, Math.max(0, next))
      report()
    },
    setSpeed(next) {
      speed = next
      report()
    },
    subscribe(changed) {
      listeners.add(changed)
      return () => listeners.delete(changed)
    }
  }
}
