import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountWorldSizedMarks } from './recipes/world-sized-marks'
import source from './recipes/world-sized-marks?raw'

export default {
  title: 'Nodes and edges/Labels',
  id: 'world-sized-marks',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const CompareUnits = {
  name: 'Scale marks with zoom or keep their size',
  render: function WorldSizedMarks() {
    const surface = useRef<HTMLDivElement>(null)
    const demo = useRef<ReturnType<typeof mountWorldSizedMarks> | null>(null)
    const [worldSized, setWorldSized] = useState(true)
    const [zoom, setZoom] = useState(1)
    const [sizing, setSizing] =
      useState<
        ReturnType<
          ReturnType<typeof mountWorldSizedMarks>['inspectLabelSizing']
        >
      >()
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
      setSizing(demo.current?.inspectLabelSizing())
    }, [worldSized, zoom])
    return (
      <Chrome>
        <h1>Scale marks with zoom or keep their size</h1>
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
        {sizing && (
          <output aria-label="Store label sizing">
            Store label: {sizing.authoredFontSize} px authored,{' '}
            {sizing.resolvedFontSize} CSS px font, {sizing.borderWidth} CSS px
            border
          </output>
        )}
        <Source source={source} />
      </Chrome>
    )
  }
}
