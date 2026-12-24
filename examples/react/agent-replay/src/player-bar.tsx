import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { Icon } from './icon'
import type { Player } from './player'
import { clock, type Run } from './run'

const speeds = [0.5, 1, 2, 4]

export function PlayerBar({ run, player }: { run: Run; player: Player }) {
  const playing = useSyncExternalStore(player.subscribe, player.isPlaying)
  const speed = useSyncExternalStore(player.subscribe, player.speed)
  const range = useRef<HTMLInputElement>(null)
  const time = useRef<HTMLSpanElement>(null)
  const { timeline } = player
  const atEnd = useSyncExternalStore(
    player.subscribe,
    () => player.at() >= timeline.length
  )
  const last = run.steps.reduce((most, { end }) => Math.max(most, end), 0)
  const marks = useMemo(() => marksOf(run, player), [run, player])

  // The slider moves in every frame, so it does not go through React.
  useEffect(() => {
    let second = -1
    function show() {
      const input = range.current!
      const at = player.at()
      input.value = String(at)
      input.style.setProperty('--fill', `${(at / timeline.length) * 100}%`)
      const now = Math.floor(timeline.realTime(at) / 1000)
      if (now === second) return
      second = now
      const text = clock(now * 1000)
      time.current!.textContent = text
      input.setAttribute('aria-valuetext', `${text} of ${clock(last)}`)
    }
    show()
    return player.subscribe(show)
  }, [player, timeline, last])

  function step(direction: 1 | -1) {
    player.pause()
    const at = player.at()
    const next =
      direction > 0
        ? timeline.start.find((start) => start > at + 1)
        : timeline.start.findLast((start) => start < at - 1)
    player.seek(next ?? (direction > 0 ? timeline.length : 0))
  }
  const label = playing ? 'Pause' : atEnd ? 'Play again' : 'Play'
  return (
    <div className="player" role="group" aria-label="Playback">
      <button
        type="button"
        className="button icon play"
        aria-label={label}
        title={label}
        onClick={() => (playing ? player.pause() : player.play())}
      >
        <Icon name={playing ? 'pause' : atEnd ? 'again' : 'play'} />
      </button>
      <button
        type="button"
        className="button quiet icon skip"
        aria-label="Previous step"
        title="Previous step"
        onClick={() => step(-1)}
      >
        <Icon name="back" />
      </button>
      <button
        type="button"
        className="button quiet icon skip"
        aria-label="Next step"
        title="Next step"
        onClick={() => step(1)}
      >
        <Icon name="next" />
      </button>
      <div className="track">
        <div className="marks" aria-hidden="true">
          {marks.map(({ at, tone }) => (
            <i
              key={`${tone}${at}`}
              data-tone={tone}
              style={{ left: `${at}%` }}
            />
          ))}
        </div>
        <input
          ref={range}
          className="range"
          type="range"
          aria-label="Time"
          min={0}
          max={timeline.length}
          step={100}
          defaultValue={0}
          onChange={({ target }) => {
            // Pausing moves the slider back to the current time.
            const at = Number(target.value)
            player.pause()
            // The slider moves in steps and may stop just before the end.
            player.seek(at > timeline.length - 100 ? timeline.length : at)
          }}
        />
      </div>
      <p className="time" title="Time in the real run. Waiting plays faster.">
        <span ref={time} /> <span>/ {clock(last)}</span>
      </p>
      <button
        type="button"
        className="button quiet speed"
        aria-label={`Speed ${speed} times. Change speed`}
        title="Change speed"
        onClick={() =>
          player.setSpeed(speeds[(speeds.indexOf(speed) + 1) % speeds.length]!)
        }
      >
        {speed}×
      </button>
    </div>
  )
}

/** Failures and changes. Marks that would touch become one. */
function marksOf(run: Run, { timeline }: Player) {
  // On a long run, a mark for each change would fill the whole line.
  const hasRoom = run.steps.filter(({ kind }) => kind === 'edit').length < 150
  const marks = new Map<string, { at: number; tone: 'failed' | 'edit' }>()
  run.steps.forEach((step, index) => {
    if (!step.failed && (step.kind !== 'edit' || !hasRoom)) return
    const tone = step.failed ? 'failed' : 'edit'
    const moment = (step.failed ? timeline.end : timeline.start)[index]!
    const at = Math.round((moment / timeline.length) * 250) / 2.5
    marks.set(`${tone}${at}`, { at, tone })
  })
  return [...marks.values()].sort((a) => (a.tone === 'failed' ? 1 : -1))
}
