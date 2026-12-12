import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createAtlasTheme,
  type AtlasTheme,
  createViewport,
  type InteractionStyleInput,
  type InteractionStyleMode
} from '@graphspotlight/renderer'

const startup = {
  selection: { edge: { stroke: '#7c2d12' } }
} satisfies InteractionStyleInput

const palette = {
  selection: {
    node: { stroke: '#b91c1c', strokeWidth: 5 },
    edge: { stroke: '#b91c1c', strokeWidth: 5 },
    label: { fill: '#991b1b' }
  },
  hover: {
    node: { stroke: '#1d4ed8', strokeWidth: 4 },
    edge: { stroke: '#1d4ed8', strokeWidth: 4 },
    label: { fill: '#1e40af' }
  },
  highlight: {
    node: { stroke: '#047857', strokeWidth: 6 },
    edge: { stroke: '#047857', strokeWidth: 6 },
    label: { fill: '#065f46' }
  }
} satisfies InteractionStyleInput

export function mountRuntimeInteractionStyles(
  surface: HTMLElement,
  mode?: 'light' | 'dark'
) {
  const atlas: AtlasTheme | undefined = mode && createAtlasTheme(mode)
  const renderer = new CanvasGraphRenderer({
    labels: atlas?.labels ?? { mode: 'all' },
    visuals: atlas && {
      node: (node) => (node.id === 'a' ? atlas.icons.server : null)
    }
  })
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', label: 'Selected node', position: { x: -90, y: -65 } },
        { id: 'b', position: { x: 90, y: -65 } },
        { id: 'c', label: 'Hovered node', position: { x: -90, y: 0 } },
        { id: 'd', position: { x: 90, y: 0 } },
        { id: 'e', label: 'Highlighted node', position: { x: -90, y: 65 } },
        { id: 'f', position: { x: 90, y: 65 } }
      ],
      edges: [
        { id: 'selected', source: 'a', target: 'b', label: 'Selected edge' },
        { id: 'hovered', source: 'c', target: 'd', label: 'Hovered edge' },
        {
          id: 'highlighted',
          source: 'e',
          target: 'f',
          label: 'Highlighted edge'
        }
      ]
    },
    renderer,
    viewport: createViewport({
      width: surface.clientWidth,
      height: surface.clientHeight
    }),
    theme: atlas?.theme ?? { edge: { arrow: { end: false } } },
    styleRules: atlas?.styleRules,
    interaction: {
      selectedNodeIds: ['a'],
      selectedEdgeIds: ['selected'],
      hoveredNodeId: 'c',
      hoveredEdgeId: 'hovered',
      highlightedNodeIds: ['e'],
      highlightedEdgeIds: ['highlighted']
    },
    interactionStyles: atlas?.interactionStyles ?? startup
  })
  engine.mount(surface)
  engine.render()
  return {
    engine,
    renderer,
    setPalette(mode: InteractionStyleMode | 'reset') {
      if (mode === 'reset') engine.resetInteractionStyles()
      else
        engine.setInteractionStyles(
          mode === 'merge' ? palette : { selection: palette.selection },
          mode
        )
    },
    selectionEdgeStyle() {
      return engine.getInteractionStyles().selection.edge
    },
    destroy: () => engine.destroy()
  }
}
