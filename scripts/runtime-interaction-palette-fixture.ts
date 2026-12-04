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

    override render(snapshot: RenderSnapshot) {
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
  const palette = () =>
    ({
      selection: {
        node: { radius: 18 },
        edge: { strokeDash: [4, 2], endMarker: { size: 17 } }
      }
    }) satisfies InteractionStyleInput
  return {
    prepare(mode: 'merge' | 'replace' | 'reset' | 'geometry') {
      engine.setInteractionState({ selectedNodeIds: ['0'] })
      if (mode === 'reset') engine.setInteractionStyles({})
      else
        engine.setInteractionStyles(
          palette(),
          mode === 'replace' ? 'replace' : 'merge'
        )
      region = undefined
    },
    repeat(mode: 'merge' | 'replace' | 'reset' | 'geometry') {
      const previous = engine.getInteractionStyles()
      if (mode === 'reset') engine.resetInteractionStyles()
      else if (mode === 'geometry')
        engine.setInteractionStyles({ selection: { node: { radius: 28 } } })
      else engine.setInteractionStyles(palette(), mode)
      return engine.getInteractionStyles() === previous
    },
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
