import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphInput,
  type GraphRegionEvent
} from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  type InteractionStyleInput,
  type RenderSnapshot
} from '@graphspotlight/renderer'

export function mountRegionPalette(surface: HTMLElement) {
  class RecordingRenderer extends CanvasGraphRenderer {
    edgeStyle: RenderSnapshot['edges'][number]['style'] | undefined
    paints = 0

    override render(snapshot: RenderSnapshot) {
      this.paints++
      this.edgeStyle = snapshot.edges[0]?.style
      super.render(snapshot)
    }
  }
  const renderer = new RecordingRenderer()
  const nodes = Array.from({ length: 6 }, (_, index) => ({
    id: String(index),
    position: { x: 90 * ((index % 3) - 1), y: 70 * Math.floor(index / 3) - 35 }
  }))
  const engine = createGraphEngine({
    graph: { nodes, edges: [{ id: 'link', source: '0', target: '1' }] },
    renderer,
    theme: { edge: { endMarker: { shape: 'diamond', size: 23 } } },
    interaction: { selectedNodeIds: ['0'] }
  })
  let region: GraphRegionEvent | undefined
  const detach = attachGraphInput(surface, engine, renderer, {
    policy: { regionSelection: { nodeMatch: 'touching' } },
    onRegionChange: (event) => {
      region = event
    }
  })
  engine.mount(surface)
  engine.render()
  const palette = (emptyLabel = false) =>
    ({
      selection: {
        node: { radius: 18 },
        edge: { strokeDash: [4, 2], endMarker: { size: 17 } },
        ...(emptyLabel ? { label: {} } : {})
      }
    }) satisfies InteractionStyleInput
  return {
    prepare(
      mode: 'merge' | 'replace' | 'reset' | 'geometry',
      emptyLabel = false
    ) {
      engine.setInteractionState({ selectedNodeIds: ['0'] })
      if (mode === 'reset')
        engine.setInteractionStyles(
          emptyLabel ? { selection: { label: {} } } : {}
        )
      else
        engine.setInteractionStyles(
          palette(),
          mode === 'replace' ? 'replace' : 'merge'
        )
      region = undefined
    },
    repeat(
      mode: 'merge' | 'replace' | 'reset' | 'geometry',
      emptyLabel = false
    ) {
      const previous = engine.getInteractionStyles()
      if (mode === 'reset') {
        engine.resetInteractionStyles()
        if (emptyLabel)
          engine.setInteractionStyles({ selection: { label: {} } })
      } else if (mode === 'geometry')
        engine.setInteractionStyles({ selection: { node: { radius: 28 } } })
      else engine.setInteractionStyles(palette(emptyLabel), mode)
      return engine.getInteractionStyles() === previous
    },
    paintCount: () => renderer.paints,
    regionResult: () => ({
      region,
      nodes: engine.getInteractionState().selectedNodeIds
    }),
    markers() {
      engine.setInteractionState({
        selectedNodeIds: ['0'],
        selectedEdgeIds: ['link']
      })
      engine.setInteractionStyles({}, 'replace')
      engine.render()
      const theme = renderer.edgeStyle?.endMarker
      const sizeOnly = {
        selection: { edge: { endMarker: { size: 17 } } }
      } satisfies InteractionStyleInput
      engine.setInteractionStyles(sizeOnly, 'replace')
      engine.render()
      const size = renderer.edgeStyle?.endMarker
      const shapeOnly = {
        selection: { edge: { endMarker: { shape: 'bar' } } }
      } satisfies InteractionStyleInput
      engine.setInteractionStyles(shapeOnly, 'replace')
      engine.render()
      return { theme, size, shape: renderer.edgeStyle?.endMarker }
    },
    destroy() {
      detach()
      engine.destroy()
    }
  }
}
