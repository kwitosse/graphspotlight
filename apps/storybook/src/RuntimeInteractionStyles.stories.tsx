import { useEffect, useRef, useState } from 'react'
import type { InteractionStyleMode } from '@graphspotlight/renderer'
import { Chrome } from './Chrome'
import { mountRuntimeInteractionStyles } from './recipes/runtime-interaction-styles'

export default {
  title: 'Edges and labels/Runtime interaction styles',
  id: 'runtime-interaction-styles'
}

const storyTitle = 'Switch an active interaction palette'

export const SwitchPalette = {
  name: storyTitle,
  render: function RuntimeInteractionStyles() {
    const surface = useRef<HTMLDivElement>(null)
    const demo = useRef<ReturnType<
      typeof mountRuntimeInteractionStyles
    > | null>(null)
    const [width, setWidth] = useState<number>()

    useEffect(() => {
      if (!surface.current) return
      const mounted = mountRuntimeInteractionStyles(surface.current)
      demo.current = mounted
      setWidth(mounted.selectionEdgeStyle()?.strokeWidth)
      return () => {
        mounted.destroy()
        demo.current = null
      }
    }, [])

    function select(mode: InteractionStyleMode | 'reset') {
      const mounted = demo.current
      if (!mounted) return
      mounted.setPalette(mode)
      setWidth(mounted.selectionEdgeStyle()?.strokeWidth)
    }

    return (
      <Chrome>
        <h1>{storyTitle}</h1>
        <div role="group" aria-label="Interaction palette">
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
        <output aria-label="Selected edge stroke width">
          {width === undefined ? '' : width + ' CSS px'}
        </output>
        <div
          ref={surface}
          aria-label="Selected, hovered and highlighted edges"
          style={{ width: '100%', maxWidth: 660, height: 320 }}
        />
      </Chrome>
    )
  }
}
