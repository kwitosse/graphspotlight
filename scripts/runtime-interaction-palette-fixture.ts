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

const emptyOverlays = {
  label: { selection: { label: {} } },
  labelInsets: { selection: { label: { backgroundInsets: {} } } },
  node: { selection: { node: {} } },
  edge: { selection: { edge: {} } },
  arrow: { selection: { edge: { arrow: {} } } },
  dragEdge: { drag: { edge: {} } }
} satisfies Record<string, InteractionStyleInput>

type Update = 'merge' | 'replace' | 'reset' | 'geometry' | 'invalid'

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
    prepare(mode: Update, overlay?: keyof typeof emptyOverlays) {
      engine.setInteractionState({ selectedNodeIds: ['0'] })
      if (mode === 'reset')
        engine.setInteractionStyles(overlay ? emptyOverlays[overlay] : {})
      else
        engine.setInteractionStyles(
          overlay && overlay !== 'label' ? {} : palette(),
          mode === 'replace' ? 'replace' : 'merge'
        )
      region = undefined
    },
    repeat(mode: Update, overlay?: keyof typeof emptyOverlays) {
      const previous = engine.getInteractionStyles()
      let rejected = false
      if (mode === 'reset') {
        engine.resetInteractionStyles()
        if (overlay) engine.setInteractionStyles(emptyOverlays[overlay])
      } else if (mode === 'geometry')
        engine.setInteractionStyles({ selection: { node: { radius: 28 } } })
      else if (mode === 'invalid') {
        try {
          engine.setInteractionStyles({
            selection: { node: { radius: 28 }, edge: { arrow: { size: NaN } } }
          })
        } catch (error) {
          if (!(error instanceof TypeError)) throw error
          rejected = true
        }
      } else
        engine.setInteractionStyles(
          overlay && overlay !== 'label'
            ? emptyOverlays[overlay]
            : palette(overlay === 'label'),
          mode
        )
      return { unchanged: engine.getInteractionStyles() === previous, rejected }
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
      const shape = renderer.edgeStyle?.endMarker
      engine.setInteractionStyles(
        { selection: { edge: { endMarker: {} } } },
        'replace'
      )
      engine.render()
      return { theme, size, shape, empty: renderer.edgeStyle?.endMarker }
    },
    destroy() {
      detach()
      engine.destroy()
    }
  }
}
