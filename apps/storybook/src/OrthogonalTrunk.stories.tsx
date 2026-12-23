import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  fixtureEdges,
  mountOrthogonalTrunk,
  type TrunkMode,
  type TrunkReadout
} from './recipes/orthogonal-trunk'
import source from './recipes/orthogonal-trunk?raw'

export default {
  id: 'orthogonal-trunk',
  title: 'Nodes and edges/Edge routing',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

const modes: Readonly<Record<TrunkMode, string>> = {
  individual: 'Individual routes',
  shared: 'Shared trunk',
  blocked: 'Block the trunk'
}

type Mounted = ReturnType<typeof mountOrthogonalTrunk>
type Capture = ReturnType<Mounted['capture']>

export const InspectOriginalEdges = {
  name: 'Merge parallel edges into one trunk',
  render: function OrthogonalTrunk() {
    const surface = useRef<HTMLDivElement>(null)
    const mounted = useRef<Mounted>()
    const [mode, setMode] = useState<TrunkMode>('shared')
    const [value, setReadout] = useState<TrunkReadout>()
    const [capture, setCapture] = useState<Capture>()
    const [error, setError] = useState('')
    useEffect(() => {
      if (!surface.current) return
      let current = true
      setReadout(undefined)
      setCapture(undefined)
      setError('')
      const handle = mountOrthogonalTrunk(surface.current, mode, setReadout)
      mounted.current = handle
      void handle.ready.catch((error: unknown) => {
        if (current) setError(String(error))
      })
      return () => {
        current = false
        mounted.current = undefined
        handle.destroy()
      }
    }, [mode])
    const report = value?.report
    function exportView() {
      try {
        setCapture(mounted.current?.capture())
      } catch (error) {
        setError(String(error))
      }
    }
    return (
      <Chrome>
        <h1>Merge parallel edges into one trunk</h1>
        <p>
          Payload and Copy share one route above the wall. Select a branch to
          see its original edge. Where the lines overlap, choose the edge by
          name. Retry and Receipt keep their own routes.
        </p>
        <div className="catalog-controls">
          {Object.entries(modes).map(([key, label]) => (
            <button
              type="button"
              aria-pressed={mode === key}
              key={key}
              onClick={() => setMode(key as TrunkMode)}
            >
              {label}
            </button>
          ))}
        </div>
        <p role="status" aria-label="Routing outcome">
          {error ||
            (report?.outcome === 'shared'
              ? 'Shared trunk accepted.'
              : report?.outcome === 'blocked'
                ? 'Trunk blocked by ' +
                  report.blocker +
                  '. Showing all four independent routes.'
                : report
                  ? 'Showing all four independent routes.'
                  : 'Routing the fixture…')}
        </p>
        <div
          ref={surface}
          className="catalog-preview catalog-canvas"
          style={{
            height: 290,
            border: 0,
            overflow: 'hidden',
            visibility: report ? 'visible' : 'hidden'
          }}
          role="region"
          aria-label="Orthogonal routes"
          data-probes={JSON.stringify(value?.probes ?? null)}
        />
        <div
          className="catalog-controls"
          role="group"
          aria-label="Original edges"
        >
          {fixtureEdges.map(({ id, source, target }) => (
            <button
              type="button"
              key={id}
              disabled={!report}
              aria-pressed={value?.selected === id}
              onClick={() => mounted.current?.select(id)}
            >
              {id} · {source} → {target}
            </button>
          ))}
        </div>
        <p role="status" aria-label="Edge inspection">
          {value?.message}
        </p>
        {report && (
          <p aria-label="Fixture counts">
            Proper crossings, independent / displayed:{' '}
            {report.baselineCrossings} / {report.shownCrossings}. Router segment
            checks: {report.routerSegmentChecks}. Trunk checks:{' '}
            {report.trunkChecks}. Shared length: {report.sharedLength}.
          </p>
        )}
        <div className="catalog-controls">
          <button type="button" disabled={!report} onClick={exportView}>
            Capture viewport
          </button>
          {capture && (
            <>
              <a href={capture.png.dataUrl} download="orthogonal-trunk.png">
                Viewport PNG (2×)
              </a>
              <a href={capture.svg.dataUrl} download="orthogonal-trunk.svg">
                Viewport SVG
              </a>
            </>
          )}
        </div>
        <p>
          <a href="../docs/guides/orthogonal-trunk.html">
            Read the fixture boundaries
          </a>
        </p>
        <Source source={source} />
      </Chrome>
    )
  }
}
