import { useEffect, useRef, useState } from 'react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { Chrome, Source } from './Chrome'
import {
  createPipelinePortEngine,
  qualifyPipelinePorts,
  type PipelineDirection,
  type PipelinePortReport,
  type PipelinePortScenario
} from './recipes/pipeline-port-fixture'
import source from './recipes/pipeline-port-fixture?raw'

export default {
  title: 'Layouts/Ports',
  id: 'pipeline-port-fixture',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const RouteReviewPipeline = {
  name: 'Choose fixed or alternative ports',
  render: function RouteReviewPipeline() {
    const surface = useRef<HTMLDivElement>(null)
    const current = useRef<ReturnType<typeof createPipelinePortEngine>>()
    const [direction, setDirection] = useState<PipelineDirection>('LR')
    const [scenario, setScenario] = useState<PipelinePortScenario>('fixed')
    const [report, setReport] = useState<PipelinePortReport>()
    const [committed, setCommitted] = useState<PipelineDirection>()
    const [busy, setBusy] = useState(true)
    const [error, setError] = useState('')

    async function run(
      orientation: PipelineDirection,
      requirement: PipelinePortScenario
    ) {
      const engine = current.current
      if (!engine) return
      setBusy(true)
      setError('')
      try {
        const next = await qualifyPipelinePorts(
          engine,
          orientation,
          requirement
        )
        if (current.current !== engine) return
        if (next.status === 'applied') setCommitted(orientation)
        setReport(next)
      } catch (failure) {
        if (current.current === engine)
          setError(failure instanceof Error ? failure.message : String(failure))
      } finally {
        if (current.current === engine) setBusy(false)
      }
    }

    useEffect(() => {
      if (!surface.current) return
      const engine = createPipelinePortEngine(new CanvasGraphRenderer())
      current.current = engine
      engine.mount(surface.current)
      void run('LR', 'fixed')
      return () => {
        current.current = undefined
        engine.destroy()
      }
    }, [])

    return (
      <Chrome>
        <h1>Choose fixed or alternative ports</h1>
        <p>
          Intake sends a payload and a retry to Review. Move the cabinet up
          until it blocks the preferred retry exit. Then compare allowing
          another side with requiring the fixed one.
        </p>
        <div className="catalog-controls">
          <label>
            Orientation{' '}
            <select
              value={direction}
              onChange={(event) =>
                setDirection(event.target.value as PipelineDirection)
              }
            >
              <option value="LR">Horizontal</option>
              <option value="TB">Vertical</option>
            </select>
          </label>
          <label>
            Port requirement{' '}
            <select
              value={scenario}
              onChange={(event) =>
                setScenario(event.target.value as PipelinePortScenario)
              }
            >
              <option value="fixed">Fixed sides</option>
              <option value="allow-alternative">
                Blocked preferred side, alternate allowed
              </option>
              <option value="blocked">
                Blocked preferred side, fixed only
              </option>
            </select>
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(direction, scenario)}
          >
            Route pipeline
          </button>
        </div>
        <div
          ref={surface}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Review pipeline"
        />
        {committed && (
          <p>
            Displayed layout: {committed === 'LR' ? 'Horizontal' : 'Vertical'}
          </p>
        )}
        <p role="status" aria-label="Routing outcome">
          {busy
            ? 'Routing pipeline…'
            : error ||
              (report?.status === 'applied'
                ? report.attempts.length === 1
                  ? 'Applied fixed sides.'
                  : 'Applied the permitted alternate.'
                : report?.status === 'work-limit'
                  ? 'Routing work limit reached. Previous layout retained.'
                  : 'No path for the fixed assignment. Previous layout retained.')}
        </p>
        {report && (
          <details>
            <summary>Port assignments and diagnostics</summary>
            <pre aria-label="Pipeline diagnostics">
              {JSON.stringify(report, null, 2)}
            </pre>
          </details>
        )}
        <Source source={source} />
      </Chrome>
    )
  }
}
