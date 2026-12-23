import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  mountDensity,
  mountMinimap,
  type MinimapMode
} from './recipes/overview-layers'
import source from './recipes/overview-layers?raw'

export default {
  title: 'Interaction and filtering/Minimap and overview',
  id: 'overview-layers',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const DensityAndMinimap = {
  name: 'Combine a minimap with a density layer',
  render: function OverviewLayers() {
    const [kind, setKind] = useState('density')
    const [detail, setDetail] = useState(false)
    const [requireFive, setRequireFive] = useState(false)
    const [external, setExternal] = useState(true)
    const [result, setResult] = useState('')
    const host = useRef<HTMLDivElement>(null)
    const panel = useRef<HTMLDivElement>(null)
    const densityCanvas = useRef<HTMLCanvasElement>(null)
    const minimap = useRef<ReturnType<typeof mountMinimap>>()
    const appearance = useRef<MinimapMode>('dots')
    useEffect(() => {
      if (!host.current) return
      if (kind === 'density') {
        if (!densityCanvas.current) return
        return mountDensity(
          host.current,
          densityCanvas.current,
          detail ? 1 : 0.5,
          requireFive ? 5 : 3,
          setResult
        )
      }
      const mounted = mountMinimap(
        host.current,
        external ? (panel.current ?? undefined) : undefined
      )
      minimap.current = mounted
      mounted.setAppearance(appearance.current)
      setResult(JSON.stringify(mounted.read(), null, 2))
      return () => {
        minimap.current = undefined
        mounted.dispose()
      }
    }, [kind, detail, requireFive, external])
    return (
      <Chrome>
        <h1>Combine a minimap with a density layer</h1>
        <p>
          Use the minimap to move around the graph. The colored cells show where
          many nodes sit close together.
        </p>
        <label>
          Overview type{' '}
          <select
            value={kind}
            onChange={(event) => setKind(event.target.value)}
          >
            <option value="density">Density cells</option>
            <option value="minimap">Minimap</option>
          </select>
        </label>
        {kind === 'density' ? (
          <div className="catalog-controls">
            <label>
              <input
                type="checkbox"
                checked={detail}
                onChange={(event) => setDetail(event.target.checked)}
              />{' '}
              Zoom to detail
            </label>
            <label>
              <input
                type="checkbox"
                checked={requireFive}
                onChange={(event) => setRequireFive(event.target.checked)}
              />{' '}
              Require five visible nodes
            </label>
          </div>
        ) : (
          <div className="catalog-controls">
            <label>
              <input
                type="checkbox"
                checked={external}
                onChange={(event) => setExternal(event.target.checked)}
              />{' '}
              Use a separate minimap panel
            </label>
            <label>
              Map appearance
              <select
                defaultValue={appearance.current}
                onChange={(event) => {
                  appearance.current = event.target.value as MinimapMode
                  minimap.current?.setAppearance(appearance.current)
                  setResult(JSON.stringify(minimap.current?.read(), null, 2))
                }}
              >
                <option value="dots">Points</option>
                <option value="graph">Graph bodies</option>
                <option value="custom">Local icon</option>
              </select>
            </label>
            <button
              type="button"
              onClick={() => {
                minimap.current?.toggleAlert()
                setResult(JSON.stringify(minimap.current?.read(), null, 2))
              }}
            >
              Toggle service warning
            </button>
            <button
              type="button"
              onClick={() =>
                setResult(JSON.stringify(minimap.current?.read(), null, 2))
              }
            >
              Read viewport
            </button>
          </div>
        )}
        <div
          ref={host}
          className="catalog-preview catalog-canvas"
          aria-label="Service graph"
        />
        {kind === 'density' ? (
          <canvas
            ref={densityCanvas}
            width={210}
            height={124}
            aria-label="Weighted density grid"
          />
        ) : (
          <div ref={panel} data-minimap-panel="" />
        )}
        <pre role="status" tabIndex={0}>
          {result}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
