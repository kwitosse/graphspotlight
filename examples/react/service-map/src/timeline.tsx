import { inWindow, type Trace, type TimeWindow } from './service-map'
import { percent, time } from './format'

interface Props {
  traces: readonly Trace[]
  windows: readonly TimeWindow[]
  current: number
  onChange: (index: number) => void
}

const barsPerWindow = 5

/** Traces over time, with the failed ones at the bottom of each bar. */
export function Timeline({ traces, windows, current, onChange }: Props) {
  const items = windows.map((window) => {
    const inside = traces.filter((trace) => inWindow(trace, window))
    const length = (window.end - window.start) / barsPerWindow
    const bars = Array.from({ length: barsPerWindow }, () => ({
      total: 0,
      failed: 0
    }))
    for (const trace of inside) {
      const index = Math.floor((trace.start - window.start) / length)
      const bar = bars[Math.max(0, Math.min(barsPerWindow - 1, index))]!
      bar.total++
      if (trace.failed) bar.failed++
    }
    return {
      window,
      bars,
      total: inside.length,
      failed: inside.filter((trace) => trace.failed).length
    }
  })
  const most = Math.max(
    1,
    ...items.flatMap(({ bars }) => bars.map(({ total }) => total))
  )
  return (
    <fieldset className="timeline">
      <legend className="sr-only">Time window</legend>
      {items.map(({ window, bars, total, failed }, index) => (
        <label key={window.start} className="window">
          <input
            className="sr-only"
            type="radio"
            name="window"
            checked={index === current}
            onChange={() => onChange(index)}
          />
          <span className="window-bars" aria-hidden="true">
            {bars.map((bar, position) => (
              <span key={position} className="bar">
                <span
                  className="bar-ok"
                  style={{
                    height: `${((bar.total - bar.failed) / most) * 100}%`
                  }}
                />
                <span
                  className="bar-failed"
                  style={{ height: `${(bar.failed / most) * 100}%` }}
                />
              </span>
            ))}
          </span>
          <span className="window-time">
            {time(window.start)}
            {index === 0 && <span> UTC</span>}
          </span>
          <span className={failed > 0 ? 'window-failed' : 'window-ok'}>
            {total === 0 ? 'No traces' : `${percent(failed / total)} failed`}
          </span>
        </label>
      ))}
    </fieldset>
  )
}
