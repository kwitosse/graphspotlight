import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import source from './recipes/input-trace?raw'
import type { InputTrace } from './recipes/input-trace'
import { mountInputTrace } from './recipes/input-trace-demo'
import demoSource from './recipes/input-trace-demo?raw'

export default {
  title: 'Interaction and filtering/Selection and input',
  id: 'input-trace',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const RecordAndReplay = {
  name: 'Record an input problem and replay it',
  render: function RecordAndReplay() {
    const host = useRef<HTMLDivElement>(null)
    const demo = useRef<ReturnType<typeof mountInputTrace>>()
    const [trace, setTrace] = useState<InputTrace>()
    const [answer, setAnswer] = useState('')
    useEffect(() => {
      if (!host.current) return
      const mounted = mountInputTrace(host.current, (next) => {
        setTrace(next)
        setAnswer('')
      })
      demo.current = mounted
      return () => mounted.destroy()
    }, [])
    const complete = trace?.steps.some(
      (step) => step.kind === 'input' && step.type === 'up'
    )
    return (
      <Chrome>
        <h1>Record an input problem and replay it</h1>
        <p>
          Choose what happens during the selection, then drag a rectangle over
          the services. The recording holds the order of input, updates and
          results. It has no names and no data, so you can attach it to a bug
          report.
        </p>
        <div className="catalog-controls">
          <button
            type="button"
            onClick={() => demo.current?.prepare('preserve')}
          >
            Update the data during the selection
          </button>
          <button
            type="button"
            onClick={() => demo.current?.prepare('replace')}
          >
            Replace the graph during the selection
          </button>
          <button
            type="button"
            disabled={!complete}
            onClick={() => {
              if (!trace) return
              void demo.current
                ?.replay(trace)
                .then((same) =>
                  setAnswer(
                    same
                      ? 'The replay did the same.'
                      : 'The replay did something else.'
                  )
                )
            }}
          >
            Replay the recording
          </button>
        </div>
        <div
          ref={host}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Recorded graph"
        />
        <p role="status">{answer}</p>
        <pre aria-label="Recording" tabIndex={0}>
          {trace && JSON.stringify(trace, null, 2)}
        </pre>
        <Source source={source} />
        <Source source={demoSource} />
      </Chrome>
    )
  }
}
