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
  title: 'Editing, import and export/Image and print export',
  id: 'headless-export',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const ValidateBeforeLaunching = {
  name: 'Check a Node.js export before running it',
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
        <h1>Check a Node.js export before running it</h1>
        <p>
          Compare a request with invalid graph data and one that was cancelled.
          Both results come from the Node.js package. Copy the example to run it
          yourself.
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
        Run this example with the published Node.js exporter and a local copy of
        Chromium. It exports the two selected services, reports each step and
        reads the size of every file.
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
