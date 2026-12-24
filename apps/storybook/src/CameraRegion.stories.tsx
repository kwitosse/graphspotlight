import { useEffect, useRef, useState } from 'react'
import type {
  RegionNodeMatch,
  RegionSelectionOperation
} from '@graphspotlight/interactions'
import type { ScreenPoint } from '@graphspotlight/renderer'
import { Chrome, Source } from './Chrome'
import { mountCameraRegion } from './recipes/camera-region'
import source from './recipes/camera-region?raw'

export default {
  title: 'Interaction and filtering/Pan and zoom',
  id: 'camera-region',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const BoundCameraAndPick = {
  name: 'Limit the camera and select an area',
  render: function CameraRegion() {
    const host = useRef<HTMLDivElement>(null)
    const workbench = useRef<ReturnType<typeof mountCameraRegion>>()
    const pointer = useRef<ScreenPoint>()
    const [result, setResult] = useState<unknown>(null)
    const [operation, setOperation] =
      useState<RegionSelectionOperation>('replace')
    const [nodeMatch, setNodeMatch] = useState<RegionNodeMatch>('center')
    const [limited, setLimited] = useState(false)
    useEffect(() => {
      if (!host.current) return
      const mounted = mountCameraRegion(host.current, setResult)
      workbench.current = mounted
      return () => {
        workbench.current = undefined
        mounted.dispose()
      }
    }, [])
    return (
      <Chrome>
        <h1>Limit the camera and select an area</h1>
        <p>
          Fit part of the graph, keep the camera inside its limits, or draw a
          rectangle to select the nodes inside it.
        </p>
        <div className="catalog-controls">
          <button type="button" onClick={() => workbench.current?.fit()}>
            Fit left region
          </button>
          <button type="button" onClick={() => workbench.current?.constrain()}>
            Constrain camera
          </button>
          <button type="button" onClick={() => workbench.current?.moveToEdge()}>
            Pan near right edge
          </button>
          <button type="button" onClick={() => workbench.current?.nudge()}>
            Move API with graph controls
          </button>
          <button type="button" onClick={() => workbench.current?.panAndZoom()}>
            Pan and zoom via graph controls
          </button>
        </div>
        <div className="catalog-controls">
          <label>
            Selection operation{' '}
            <select
              value={operation}
              onChange={(event) =>
                setOperation(event.target.value as RegionSelectionOperation)
              }
            >
              <option value="replace">Replace</option>
              <option value="add">Add</option>
              <option value="subtract">Subtract</option>
              <option value="toggle">Toggle</option>
            </select>
          </label>
          <label>
            Match nodes by{' '}
            <select
              value={nodeMatch}
              onChange={(event) =>
                setNodeMatch(event.target.value as RegionNodeMatch)
              }
            >
              <option value="center">Center</option>
              <option value="touching">Touching bounds</option>
              <option value="contained">Contained bounds</option>
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={limited}
              onChange={(event) => setLimited(event.target.checked)}
            />{' '}
            Limit to one selection ID
          </label>
          <button
            type="button"
            onClick={() => {
              const active = workbench.current
              if (!active) return
              const { width, height } = active.viewport()
              active.selectionRegion(
                { x: 0, y: 0 },
                { x: width / 2, y: height },
                operation,
                nodeMatch,
                limited
              )
            }}
          >
            Select left half
          </button>
          <button
            type="button"
            onClick={() => {
              const active = workbench.current
              if (!active) return
              const { width, height } = active.viewport()
              active.selectionRegion(
                { x: 0, y: 0 },
                { x: width / 2, y: height },
                operation,
                nodeMatch,
                false,
                true
              )
            }}
          >
            Change data during selection
          </button>
        </div>
        <div
          ref={host}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Service selection surface"
          tabIndex={0}
          onPointerDown={(event) => {
            if (!workbench.current?.acceptsPointerFrom(event.target)) return
            const rect = event.currentTarget.getBoundingClientRect()
            pointer.current = {
              x: event.clientX - rect.left,
              y: event.clientY - rect.top
            }
            event.currentTarget.setPointerCapture(event.pointerId)
          }}
          onPointerCancel={() => {
            pointer.current = undefined
          }}
          onPointerUp={(event) => {
            const start = pointer.current
            pointer.current = undefined
            if (!start) return
            const rect = event.currentTarget.getBoundingClientRect()
            const end = {
              x: Math.max(0, Math.min(rect.width, event.clientX - rect.left)),
              y: Math.max(0, Math.min(rect.height, event.clientY - rect.top))
            }
            workbench.current?.selectionRegion(
              start,
              end,
              operation,
              nodeMatch,
              limited
            )
          }}
        />
        <pre role="status" tabIndex={0}>
          {result
            ? JSON.stringify(result, null, 2)
            : 'Choose a camera or region operation.'}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
