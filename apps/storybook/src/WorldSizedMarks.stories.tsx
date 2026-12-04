import { useEffect, useRef, useState } from 'react'
import { Chrome } from './Chrome'
import { mountWorldSizedMarks } from './recipes/world-sized-marks'

export default {
  title: 'Edges and labels/World-sized marks',
  id: 'world-sized-marks'
}

export const CompareUnits = {
  name: 'Compare world sizes and CSS pixels',
  render: function WorldSizedMarks() {
    const surface = useRef<HTMLDivElement>(null)
    const demo = useRef<ReturnType<typeof mountWorldSizedMarks> | null>(null)
    const [worldSized, setWorldSized] = useState(true)
    const [zoom, setZoom] = useState(1)
    useEffect(() => {
      if (!surface.current) return
      demo.current = mountWorldSizedMarks(surface.current, worldSized)
      return () => {
        demo.current?.destroy()
        demo.current = null
      }
    }, [worldSized])
    useEffect(() => {
      demo.current?.setZoom(zoom)
    }, [worldSized, zoom])
    return (
      <Chrome>
        <label>
          <input
            type="checkbox"
            checked={worldSized}
            onChange={(event) => setWorldSized(event.target.checked)}
          />{' '}
          Scale labels and edge with zoom
        </label>
        <label>
          Zoom{' '}
          <input
            type="range"
            min={0.3}
            max={2.6}
            step={0.01}
            value={zoom}
            onChange={(event) => setZoom(event.target.valueAsNumber)}
          />
        </label>
        <output aria-label="Zoom factor">{zoom.toFixed(2)}×</output>
        <div
          ref={surface}
          aria-label="Store to hub supply graph"
          style={{ width: '100%', maxWidth: 540, height: 240 }}
        />
      </Chrome>
    )
  }
}
