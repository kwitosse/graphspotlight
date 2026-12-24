import { useEffect, useRef, useState } from 'react'
import type { InteractionStyleMode } from '@graphspotlight/renderer'
import { Chrome } from './Chrome'
import { mountRuntimeInteractionStyles } from './recipes/runtime-interaction-styles'

export default {
  title: 'Interaction and filtering/Selection and input',
  id: 'runtime-interaction-styles',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const SwitchPalette = {
  name: 'Change hover and selection colors',
  render: function RuntimeInteractionStyles() {
    const surface = useRef<HTMLDivElement>(null)
    const demo = useRef<ReturnType<
      typeof mountRuntimeInteractionStyles
    > | null>(null)
    const [appearance, setAppearance] = useState<'light' | 'dark'>()
    const [width, setWidth] = useState<number>()

    useEffect(() => {
      if (!surface.current) return
      const mounted = mountRuntimeInteractionStyles(surface.current, appearance)
      demo.current = mounted
      setWidth(mounted.selectionEdgeStyle()?.strokeWidth)
      return () => {
        mounted.destroy()
        demo.current = null
      }
    }, [appearance])

    function select(mode: InteractionStyleMode | 'reset') {
      const mounted = demo.current
      if (!mounted) return
      mounted.setPalette(mode)
      setWidth(mounted.selectionEdgeStyle()?.strokeWidth)
    }

    return (
      <Chrome>
        <header className="catalog-title">
          <h1>Change hover and selection colors</h1>
          <p>
            Choose a theme, then compare how each palette changes the three
            edges.
          </p>
        </header>
        <div className="graph-lab">
          <div
            className="graph-lab-surface"
            ref={surface}
            aria-label="Selected, hovered and highlighted edges"
            style={{ minHeight: 320, overflow: 'hidden' }}
          />
          <div
            className="graph-lab-controls"
            role="group"
            aria-label="Interaction palette"
          >
            <label>
              Theme
              <select
                value={appearance ?? 'default'}
                onChange={(event) => {
                  const value = event.currentTarget.value
                  setAppearance(
                    value === 'light' || value === 'dark' ? value : undefined
                  )
                }}
              >
                <option value="default">Host palette</option>
                <option value="light">Atlas light</option>
                <option value="dark">Atlas dark</option>
              </select>
            </label>
            <div>
              Selected edge
              <output aria-label="Selected edge stroke width">
                {width === undefined ? '' : width + ' CSS px'}
              </output>
            </div>
            <button type="button" onClick={() => select('merge')}>
              Merge palette with defaults
            </button>
            <button type="button" onClick={() => select('replace')}>
              Replace with selection palette
            </button>
            <button type="button" onClick={() => select('reset')}>
              Restore startup palette
            </button>
          </div>
        </div>
      </Chrome>
    )
  }
}
