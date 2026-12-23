import { useEffect, useState } from 'react'
import type { TraceStep } from './service-map'
import { duration } from './format'
import { Icon } from './icon'

interface Props {
  name: string
  step: TraceStep
  index: number
  count: number
  onStep: (index: number) => void
  onClose: () => void
}

const stepTime = 1200

/**
 * Plays the calls of one trace in order. Every call gets the same time on
 * screen, because a 2 ms call next to a 2 s call would be invisible.
 */
export function ReplayBar(props: Props) {
  const { name, step, index, count, onStep, onClose } = props
  const [playing, setPlaying] = useState(
    () => !matchMedia('(prefers-reduced-motion: reduce)').matches
  )
  const atEnd = index === count - 1
  useEffect(() => {
    if (!playing) return
    if (atEnd) {
      setPlaying(false)
      return
    }
    const timer = setTimeout(() => onStep(index + 1), stepTime)
    return () => clearTimeout(timer)
  }, [playing, atEnd, index, onStep])

  function go(next: number) {
    setPlaying(false)
    onStep(next)
  }
  return (
    <div className="replay" role="group" aria-label="Trace playback">
      <p>
        <span className="replay-count">
          {index + 1} of {count}
        </span>{' '}
        <b>{name}</b>{' '}
        <span className={step.span.failed ? 'replay-failed' : undefined}>
          {duration(step.span.duration)}
          {step.span.failed && ', failed'}
        </span>
      </p>
      {button('Previous call', 'previous', () => go(index - 1), index === 0)}
      {button(
        playing ? 'Pause' : atEnd ? 'Play again' : 'Play',
        playing ? 'pause' : 'play',
        () => {
          if (atEnd) onStep(0)
          setPlaying(!playing)
        }
      )}
      {button('Next call', 'next', () => go(index + 1), atEnd)}
      {button('Close playback', 'close', onClose)}
    </div>
  )
}

function button(
  label: string,
  icon: 'previous' | 'pause' | 'play' | 'next' | 'close',
  onClick: () => void,
  disabled = false
) {
  return (
    <button
      className="button quiet icon"
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} />
    </button>
  )
}
