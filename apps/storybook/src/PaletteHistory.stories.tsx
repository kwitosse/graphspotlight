import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountPaletteHistory } from './recipes/palette-history'
import source from './recipes/palette-history?raw'

export default {
  title: 'Navigate and edit/Palette and undo',
  id: 'palette-history'
}

export const EditWithKeyboard = {
  name: 'Add services from a palette and undo safely',
  render: function PaletteHistory() {
    const target = useRef<HTMLDivElement>(null)
    const palette = useRef<HTMLDivElement>(null)
    const controls = useRef<ReturnType<typeof mountPaletteHistory>>()
    const [report, setReport] = useState<unknown>()
    useEffect(() => {
      if (!target.current || !palette.current) return
      const mounted = mountPaletteHistory(
        target.current,
        palette.current,
        setReport
      )
      controls.current = mounted
      return () => {
        controls.current = undefined
        mounted.destroy()
      }
    }, [])
    return (
      <Chrome>
        <h1>Add services from a palette and undo safely</h1>
        <p>
          Drag a relay to the graph or activate the palette with Enter. Focus
          the graph for Ctrl or Command+Z, or use the undo buttons. Compare
          label hits before and after a real rename.
        </p>
        <div
          ref={palette}
          className="catalog-controls"
          role="group"
          aria-label="Service palette"
        >
          <button type="button" data-graphora-palette-item="relay">
            Place monitoring relay
          </button>
        </div>
        <div
          ref={target}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Editable service graph"
          tabIndex={0}
        />
        <div className="catalog-controls">
          <button type="button" onClick={() => controls.current?.undo()}>
            Undo graph change
          </button>
          <button type="button" onClick={() => controls.current?.redo()}>
            Redo graph change
          </button>
          <button
            type="button"
            onClick={() => controls.current?.compareLabels()}
          >
            Rename and compare gateway label
          </button>
        </div>
        <pre role="status" tabIndex={0}>
          {JSON.stringify(report, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
