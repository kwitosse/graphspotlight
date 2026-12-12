import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createAtlasTheme,
  type AtlasTheme,
  type AutomaticLabelOptions,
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
  const compact = surface.clientWidth < 420
  const rowHeight = atlas ? 92 : 65
  // A compact host can tighten caption spacing while retaining the overlap policy.
  const labels: AutomaticLabelOptions = atlas
    ? {
        ...atlas.labels,
        collisionPadding:
          compact && atlas.labels.avoidNodeOverlap
            ? 1
            : atlas.labels.collisionPadding,
        edgeLabelGap: compact ? 5 : atlas.labels.edgeLabelGap
      }
    : { mode: 'all' }
  const renderer = new CanvasGraphRenderer({
    labels,
    visuals: atlas && {
      node: (node) => (node.id === 'a' ? atlas.icons.server : null)
    }
  })
  const engine = createGraphEngine({
    graph: {
      nodes: [
        {
          id: 'a',
          label: 'Selected node',
          position: { x: -90, y: -rowHeight }
        },
        { id: 'b', position: { x: 90, y: -rowHeight } },
        { id: 'c', label: 'Hovered node', position: { x: -90, y: 0 } },
        { id: 'd', position: { x: 90, y: 0 } },
        {
          id: 'e',
          label: 'Highlighted node',
          position: { x: -90, y: rowHeight }
        },
        { id: 'f', position: { x: 90, y: rowHeight } }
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
    styleRules: atlas && {
      edges: atlas.styleRules.edges.map((rule) => ({
        id: 'palette-' + rule.id,
        appearance: { label: { ...rule.appearance.label, fontSize: 12.5 } }
      }))
    },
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
