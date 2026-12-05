import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountLayoutPresentation } from './recipes/layout-presentation'
import source from './recipes/layout-presentation?raw'

export default {
  title: 'Layout and groups/Layout options',
  id: 'layout-presentation'
}

export const LayoutTransaction = {
  name: 'Preview, apply and animate layout changes',
  render: function LayoutTransaction() {
    const host = useRef<HTMLDivElement>(null)
    const scene = useRef<ReturnType<typeof mountLayoutPresentation>>()
    const [result, setResult] = useState<unknown>()
    const [busy, setBusy] = useState(false)
    useEffect(() => {
      if (!host.current) return
      const workspace = mountLayoutPresentation(host.current, setResult)
      scene.current = workspace
      return () => {
        scene.current = undefined
        workspace.destroy()
      }
    }, [])
    async function preview(
      action: Parameters<
        ReturnType<typeof mountLayoutPresentation>['runPreview']
      >[0]
    ) {
      setBusy(true)
      try {
        await scene.current?.runPreview(action)
      } finally {
        setBusy(false)
      }
    }
    return (
      <Chrome>
        <h1>Preview, apply and animate layout changes</h1>
        <p>
          Try a new layout in the Canvas. Compare picking and stored positions
          before applying or restoring it. Advance the animation clock in 25 ms
          steps to inspect intermediate camera and layout state. Try Fit now or
          wheel zoom during the layout that yields camera control.
        </p>
        <fieldset className="catalog-controls" disabled={busy}>
          <legend>Layout transaction</legend>
          <button type="button" onClick={() => void preview('preview')}>
            Preview grid
          </button>
          <button type="button" onClick={() => void preview('apply')}>
            Apply preview
          </button>
          <button type="button" onClick={() => void preview('restore')}>
            Restore prior positions
          </button>
          <button type="button" onClick={() => void preview('discard')}>
            Discard preview
          </button>
          <button type="button" onClick={() => void preview('edit source')}>
            Rename gateway
          </button>
          <button
            type="button"
            onClick={() => void preview('outdated revision')}
          >
            Try an outdated revision
          </button>
        </fieldset>
        <fieldset className="catalog-controls" disabled={busy}>
          <legend>Animation</legend>
          <button
            type="button"
            onClick={() => scene.current?.runMotion('layout animation')}
          >
            Animate a layout
          </button>
          <button
            type="button"
            onClick={() =>
              scene.current?.runMotion('layout with manual zoom and fit')
            }
          >
            Animate a layout with manual zoom and fit
          </button>
          <button
            type="button"
            onClick={() => scene.current?.runMotion('fit now')}
          >
            Fit now
          </button>
          <button
            type="button"
            onClick={() => scene.current?.runMotion('zoom now')}
          >
            Zoom now
          </button>
          <button
            type="button"
            onClick={() => scene.current?.runMotion('camera animation')}
          >
            Animate the camera
          </button>
          <button
            type="button"
            onClick={() => scene.current?.runMotion('reduced motion')}
          >
            Move with reduced motion
          </button>
          <button
            type="button"
            onClick={() => scene.current?.runMotion('advance')}
          >
            Advance 25 ms
          </button>
          <button
            type="button"
            onClick={() => scene.current?.runMotion('cancel animation')}
          >
            Cancel animation
          </button>
        </fieldset>
        <div
          ref={host}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Layout transaction graph"
        />
        <pre role="status" tabIndex={0}>
          {JSON.stringify(result, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
