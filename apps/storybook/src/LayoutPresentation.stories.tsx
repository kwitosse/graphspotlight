import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountLayoutPresentation } from './recipes/layout-presentation'
import source from './recipes/layout-presentation?raw'

export default {
  title: 'Layouts/Updates and preview',
  id: 'layout-presentation',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const LayoutTransaction = {
  name: 'Preview and animate a layout change',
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
        <h1>Preview and animate a layout change</h1>
        <p>
          Try a new layout on screen before you apply it. Move the animation
          forward in 25 ms steps and compare the drawn and stored positions. If
          you zoom or pan during the animation, the camera follows you instead.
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
            Restore previous positions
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
            Move without animation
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
