import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountPresentationTimeline } from './recipes/presentation-timeline'
import source from './recipes/presentation-timeline?raw'

export default {
  title: 'Nodes and edges/Flow and width',
  id: 'presentation-timeline',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const SampleAndExport = {
  name: 'Animate edge flow and colors',
  render: function PresentationTimeline() {
    const host = useRef<HTMLDivElement>(null)
    const active = useRef<ReturnType<typeof mountPresentationTimeline>>()
    const [report, setReport] = useState<unknown>()
    useEffect(() => {
      if (!host.current) return
      const timeline = mountPresentationTimeline(host.current, setReport)
      active.current = timeline
      return () => {
        active.current = undefined
        timeline.destroy()
      }
    }, [])
    return (
      <Chrome>
        <h1>Animate edge flow and colors</h1>
        <p>
          Move the animation forward step by step and watch the flow dots and
          colors change. Then export the selection, or see an export refused
          because the image is too large.
        </p>
        <div className="catalog-controls">
          <button type="button" onClick={() => active.current?.advance()}>
            Advance 125 ms
          </button>
          <button type="button" onClick={() => active.current?.changeStyle()}>
            Apply maintenance colors
          </button>
          <button type="button" onClick={() => active.current?.finish()}>
            Finish color transition
          </button>
          <label>
            <input
              type="checkbox"
              onChange={(event) =>
                active.current?.pauseFlow(event.target.checked)
              }
            />{' '}
            Pause traffic flow
          </label>
          <button type="button" onClick={() => active.current?.rejectStyle()}>
            Reject a failed color rule
          </button>
          <button type="button" onClick={() => active.current?.capture(false)}>
            Export current selection
          </button>
          <button type="button" onClick={() => active.current?.capture(true)}>
            Test bitmap size limit
          </button>
        </div>
        <div
          ref={host}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Traffic presentation"
        />
        <pre role="status" tabIndex={0}>
          {JSON.stringify(report, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
