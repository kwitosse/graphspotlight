import { useEffect, useState } from 'react'
import { Chrome, Source } from './Chrome'
import formatsSource from './recipes/export-job?raw'
import nodeSource from './recipes/export-request-validation?raw'

type Captures = Record<
  'invalid' | 'aborted',
  {
    code: string
    phases: string[]
    inputByteLimit: number
    cleanupIssues: number
    callerReason?: string
  }
>

export default {
  title: 'Import, export and integrate/Export an image',
  id: 'headless-export'
}

export const ValidateBeforeLaunching = {
  name: 'Validate a Node.js export request before launch',
  render: function ExportRequest() {
    const [mode, setMode] = useState<keyof Captures>('invalid')
    const [captures, setCaptures] = useState<Captures>()
    const [failed, setFailed] = useState(false)
    useEffect(() => {
      const controller = new AbortController()
      void fetch('./export-request.json', { signal: controller.signal })
        .then(async (response) => {
          if (!response.ok) throw new Error('Capture could not be read.')
          setCaptures((await response.json()) as Captures)
        })
        .catch(() => {
          if (!controller.signal.aborted) setFailed(true)
        })
      return () => controller.abort()
    }, [])
    const capture = captures?.[mode]
    return (
      <Chrome>
        <h1>Validate a Node.js export request before launch</h1>
        <p>
          Compare two inputs run against the Node.js package during this site
          build. Copy the example to reproduce the result in Node.js.
        </p>
        <div className="catalog-controls">
          <label>
            Request{' '}
            <select
              value={mode}
              onChange={(event) =>
                setMode(event.target.value as keyof Captures)
              }
            >
              <option value="invalid">Invalid graph JSON</option>
              <option value="aborted">Abort before launch</option>
            </select>
          </label>
          <button type="button" onClick={() => setMode('invalid')}>
            Reset
          </button>
          <a href="../docs/api/reference/modules/_graphspotlight_export-browser.html">
            Export API reference
          </a>
        </div>
        {failed && (
          <p role="alert">The Node.js fixture result could not be loaded.</p>
        )}
        {capture && (
          <pre role="status" tabIndex={0}>
            {JSON.stringify(capture, null, 2)}
          </pre>
        )}
        <Source source={nodeSource} />
      </Chrome>
    )
  }
}

export const VerifiedFormats = {
  name: 'Export PNG, SVG and PDF from Node.js',
  render: () => (
    <Chrome>
      <h1>Export PNG, SVG and PDF from Node.js</h1>
      <p>
        Run this example with the published Node.js exporter and a local
        Chromium executable. It exports the selected service pair, reports each
        phase and reads image, vector and paper metadata from the same job.
      </p>
      <p>
        The installed-consumer check runs this example with the packed SDK. It
        checks the selection scope, custom and preset paper sizes, checksums,
        and zero network requests.
      </p>
      <a href="../docs/guides/headless-export.html" target="_top">
        Node.js export guide
      </a>
      <Source source={formatsSource} label="Node.js export recipe" />
    </Chrome>
  )
}
