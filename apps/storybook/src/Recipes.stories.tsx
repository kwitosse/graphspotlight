import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import type { GraphRendererPreference } from '@graphspotlight/renderer-webgl'
import { graphJsonPresets, inspectGraphJson } from './recipes/graph-json'
import parseSource from './recipes/graph-json?raw'
import { arrangeServices } from './recipes/worker-layout'
import workerSource from './recipes/worker-layout?raw'
import { mountRenderer, type RendererReadout } from './recipes/webgl-renderer'
import webglSource from './recipes/webgl-renderer?raw'

export default {
  title: 'API reference/Core recipes',
  id: 'recipes',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const ValidateAndSerializeGraph = {
  name: 'Validate graph JSON',
  render: function JsonInspector() {
    const [preset, setPreset] = useState<keyof typeof graphJsonPresets>('Valid')
    const [input, setInput] = useState(graphJsonPresets.Valid)
    const [space, setSpace] = useState(2)
    const [result, setResult] = useState<ReturnType<typeof inspectGraphJson>>()
    function reset(next: keyof typeof graphJsonPresets = 'Valid') {
      setPreset(next)
      setInput(graphJsonPresets[next])
      setSpace(2)
      setResult(undefined)
    }
    return (
      <Chrome>
        <h1>Validate graph JSON</h1>
        <p>
          Choose a sample or edit the JSON, then validate it. An invalid edge
          shows its ID and the field to fix.
        </p>
        <div className="catalog-controls">
          <label>
            Preset{' '}
            <select
              value={preset}
              onChange={(event) =>
                reset(event.target.value as keyof typeof graphJsonPresets)
              }
            >
              {Object.keys(graphJsonPresets).map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <label>
            Indentation{' '}
            <select
              value={space}
              onChange={(event) => setSpace(Number(event.target.value))}
            >
              <option value={0}>Compact</option>
              <option value={2}>Two spaces</option>
              <option value={4}>Four spaces</option>
            </select>
          </label>
        </div>
        <label>
          Graph JSON{' '}
          <textarea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            rows={9}
            spellCheck={false}
          />
        </label>
        <div className="catalog-controls">
          <button
            type="button"
            data-primary
            onClick={() => setResult(inspectGraphJson(input, space))}
          >
            Validate graph
          </button>
          <button type="button" onClick={() => reset()}>
            Reset
          </button>
          <a href="../docs/concepts/machine-readable-docs.html">
            Graph JSON contract
          </a>
        </div>
        {result && (
          <>
            <p role="status" className="result">
              {result.code ??
                result.nodeCount + ' nodes and ' + result.edgeCount + ' edges'}
            </p>
            <pre tabIndex={0}>
              {result.json ?? JSON.stringify(result.issues, null, 2)}
            </pre>
          </>
        )}
        <Source source={parseSource} />
      </Chrome>
    )
  }
}

export const BrowserWorkerLayout = {
  name: 'Compare worker and main-thread layouts',
  render: function WorkerLayout() {
    const [mode, setMode] = useState<'worker' | 'cpu'>('worker')
    const [result, setResult] = useState('Ready to arrange.')
    const active = useRef<AbortController>()
    useEffect(() => () => active.current?.abort(), [])
    async function run() {
      active.current?.abort()
      const controller = new AbortController()
      active.current = controller
      setResult('Arranging…')
      try {
        const layout = await arrangeServices(mode, controller.signal)
        if (active.current === controller)
          setResult(JSON.stringify(layout, null, 2))
      } catch (error) {
        if (active.current === controller)
          setResult(controller.signal.aborted ? 'Cancelled.' : String(error))
      }
    }
    return (
      <Chrome>
        <h1>Compare worker and main-thread layouts</h1>
        <p>
          Run the same graph in a worker and on the main thread, then compare
          the positions. The worker needs a browser with module workers.
        </p>
        <div className="catalog-controls">
          <label>
            Layout backend{' '}
            <select
              value={mode}
              onChange={(event) => setMode(event.target.value as typeof mode)}
            >
              <option value="worker">Browser Worker</option>
              <option value="cpu">CPU</option>
            </select>
          </label>
          <button type="button" data-primary onClick={() => void run()}>
            Arrange services
          </button>
          <button
            type="button"
            onClick={() => {
              active.current?.abort()
              active.current = undefined
              setMode('worker')
              setResult('Ready to arrange.')
            }}
          >
            Reset
          </button>
          <a href="../docs/getting-started/isolated-consumers.html">
            Worker setup
          </a>
        </div>
        <pre role="status" tabIndex={0}>
          {result}
        </pre>
        <Source source={workerSource} />
      </Chrome>
    )
  }
}

export const WebGlFallback = {
  name: 'Use WebGL with a Canvas fallback',
  render: function WebGl() {
    const [report, setReport] = useState<RendererReadout>()
    const [fallback, setFallback] = useState(false)
    const [preference, setPreference] =
      useState<GraphRendererPreference>('webgl')
    const [details, setDetails] =
      useState<Omit<ReturnType<typeof mountRenderer>, 'destroy'>>()
    const [generation, setGeneration] = useState(0)
    const [error, setError] = useState('')
    const host = useRef<HTMLDivElement>(null)
    useEffect(() => {
      if (!host.current) return
      try {
        setError('')
        const { destroy, ...readout } = mountRenderer(
          host.current,
          preference,
          fallback,
          setReport
        )
        setDetails(readout)
        return destroy
      } catch (failure) {
        setError(String(failure))
      }
    }, [preference, fallback, generation])
    return (
      <Chrome>
        <h1>Use WebGL with a Canvas fallback</h1>
        <p>
          See which renderer is active. Turn off WebGL to see Canvas take over.
        </p>
        <div className="catalog-controls">
          <label>
            Renderer preference{' '}
            <select
              value={preference}
              onChange={(event) => {
                const option = event.target.value
                setPreference(
                  option === 'auto' || option === 'canvas' ? option : 'webgl'
                )
              }}
            >
              <option value="webgl">WebGL with Canvas fallback</option>
              <option value="canvas">Canvas</option>
              <option value="auto">Auto detect</option>
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={fallback}
              onChange={(event) => setFallback(event.target.checked)}
            />{' '}
            Disable WebGL
          </label>
          <button
            type="button"
            onClick={() => {
              setFallback(false)
              setPreference('webgl')
              setGeneration(generation + 1)
            }}
          >
            Reset
          </button>
          <a href="../docs/guides/gpu.html">GPU capabilities</a>
        </div>
        <div
          ref={host}
          className="catalog-preview catalog-canvas"
          role="img"
          aria-label="API connects to Store"
        />
        {error && <p role="alert">{error}</p>}
        <p className="result" role="status" data-backend={report?.backend}>
          {report
            ? report.backend +
              ('fallbackReason' in report && report.fallbackReason
                ? ' · ' + report.fallbackReason
                : '')
            : 'Waiting for a frame.'}
        </p>
        {report && details && (
          <details>
            <summary>Backend report and capability matrix</summary>
            <pre aria-label="Backend report" tabIndex={0}>
              {JSON.stringify({ frame: report, ...details }, null, 2)}
            </pre>
          </details>
        )}
        <Source source={webglSource} />
      </Chrome>
    )
  }
}
