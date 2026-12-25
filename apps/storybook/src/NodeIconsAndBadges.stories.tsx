import { useEffect, useRef, useState } from 'react'
import type { NodeBadgePosition } from '@graphspotlight/renderer'
import { Chrome, Source } from './Chrome'
import {
  mountNodeIconsAndBadges,
  type BadgeControls
} from './recipes/node-icons-and-badges'
import source from './recipes/node-icons-and-badges?raw'

export default {
  title: 'Nodes and edges/Badges and charts',
  id: 'node-icons-and-badges'
}

const corners: readonly NodeBadgePosition[] = [
  'top-right',
  'top-left',
  'bottom-right',
  'bottom-left'
]

export const FromData = {
  name: 'Show icons, images and badges on nodes',
  render: function NodeIconsAndBadges() {
    const surface = useRef<HTMLDivElement>(null)
    const demo = useRef<ReturnType<typeof mountNodeIconsAndBadges> | null>(null)
    const [controls, setControls] = useState<BadgeControls>({
      corner: 'top-right',
      labels: 'inside'
    })
    const latest = useRef(controls)
    const [webgl, setWebgl] = useState(false)
    const [exported, setExported] = useState('')

    useEffect(() => {
      if (!surface.current) return
      const mounted = mountNodeIconsAndBadges(
        surface.current,
        latest.current,
        webgl ? 'webgl' : 'canvas'
      )
      demo.current = mounted
      return () => {
        mounted.destroy()
        demo.current = null
      }
    }, [webgl])
    useEffect(() => {
      latest.current = controls
      demo.current?.show(controls)
    }, [controls])

    return (
      <Chrome>
        <h1>Show icons, images and badges on nodes</h1>
        <p>
          Style rules turn the kind, the alerts and the status of each record
          into an icon or image and badges.
        </p>
        <div className="catalog-controls">
          <label>
            Alerts at{' '}
            <select
              value={controls.corner}
              onChange={(event) =>
                setControls({
                  ...controls,
                  corner: event.currentTarget.value as NodeBadgePosition
                })
              }
            >
              {corners.map((corner) => (
                <option key={corner}>{corner}</option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={controls.labels === 'inside'}
              onChange={(event) =>
                setControls({
                  ...controls,
                  labels: event.currentTarget.checked ? 'inside' : 'below'
                })
              }
            />{' '}
            Names inside wide nodes
          </label>
          <label>
            <input
              type="checkbox"
              checked={webgl}
              onChange={(event) => setWebgl(event.currentTarget.checked)}
            />{' '}
            Draw with WebGL
          </label>
          <button
            type="button"
            onClick={() => setExported(demo.current?.svg() ?? '')}
          >
            Export SVG
          </button>
        </div>
        <div
          ref={surface}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Accounts under review"
        />
        {exported && (
          <img
            className="catalog-preview"
            alt="Exported graph"
            src={'data:image/svg+xml,' + encodeURIComponent(exported)}
          />
        )}
        <Source source={source} />
      </Chrome>
    )
  }
}
