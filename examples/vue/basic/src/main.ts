import {
  darkNetwork,
  networkTheme,
  prefersDark,
  watchColorScheme
} from '../../../shared/quick-start.js'
import {
  computed,
  createApp,
  defineComponent,
  h,
  onUnmounted,
  ref,
  shallowRef
} from 'vue'

import type { GraphId, RawGraph } from '@graphspotlight/core'
import { createCircularLayout } from '@graphspotlight/layouts'
import { worldToScreen } from '@graphspotlight/renderer'
import {
  Graph,
  useGraphSelector,
  type GraphExpose,
  type GraphNodeClickEvent,
  type GraphSelectionState
} from '@graphspotlight/vue'

import './style.css'

interface Service {
  readonly team: string
}

const baseGraph: RawGraph<Service> = {
  nodes: [
    { id: 'ingest', label: 'Ingest', data: { team: 'Data' } },
    { id: 'model', label: 'Model', data: { team: 'Platform' } },
    { id: 'render', label: 'Render', data: { team: 'Frontend' } },
    { id: 'interact', label: 'Interact', data: { team: 'Frontend' } }
  ],
  edges: [
    { source: 'ingest', target: 'model', directed: true },
    { source: 'model', target: 'render', directed: true },
    { source: 'render', target: 'interact', directed: true },
    { source: 'interact', target: 'model', directed: true }
  ]
}

const withAudit: RawGraph<Service> = {
  nodes: [
    ...baseGraph.nodes,
    { id: 'audit', label: 'Audit', data: { team: 'Security' } }
  ],
  edges: [
    ...(baseGraph.edges ?? []),
    { source: 'model', target: 'audit', directed: true }
  ]
}

const themes = {
  light: networkTheme,
  dark: darkNetwork,
  contrast: {
    backgroundColor: '#ffffff',
    node: { fill: '#7a2e8e', radius: 22 },
    edge: { stroke: '#1f2933', strokeWidth: 3 },
    label: { visible: true, fill: '#111111' }
  }
} as const

// A stable layout identity keeps the engine alive across graph updates.
const layout = createCircularLayout<Service>({ radius: 140 })

const App = defineComponent({
  name: 'VueGraphExample',
  setup() {
    const graph = shallowRef(baseGraph)
    const theme = ref<'light' | 'contrast'>('light')
    const dark = ref(prefersDark())
    onUnmounted(watchColorScheme((next) => (dark.value = next)))
    const visible = ref(true)
    const narrow = ref(false)
    const selection = shallowRef<GraphSelectionState | undefined>(undefined)
    const clicked = ref<GraphId | null>(null)
    const graphRef = shallowRef<GraphExpose<Service> | null>(null)
    const lifecycle = ref({ ready: 0, destroyed: 0 })
    const engine = computed(() => graphRef.value?.engine ?? null)
    const nodeCount = useGraphSelector(
      engine,
      (snapshot) => snapshot?.nodes.length ?? 0
    )
    const selectedLabel = computed(() => {
      const ids = selection.value?.selectedNodeIds ?? []
      return ids.length === 0
        ? 'Nothing selected.'
        : `Selected: ${ids.join(', ')}`
    })

    const status = shallowRef<HTMLElement | null>(null)
    const onReady = (api: GraphExpose<Service>) => {
      lifecycle.value = { ...lifecycle.value, ready: lifecycle.value.ready + 1 }
      const engine = api.getEngine()
      // Screen positions let browser checks click real nodes on the canvas.
      engine?.onLifecycle('render:after', () => {
        const viewport = engine.getViewport()
        if (status.value === null) return
        status.value.dataset.positions = JSON.stringify(
          engine.snapshot().nodes.map((node) => ({
            id: node.id,
            screen: node.position
              ? worldToScreen(viewport, node.position)
              : null
          }))
        )
      })
      engine?.onLifecycle('engine:destroyed', () => {
        lifecycle.value = {
          ...lifecycle.value,
          destroyed: lifecycle.value.destroyed + 1
        }
      })
    }
    const onNodeClick = (event: GraphNodeClickEvent<Service>) => {
      clicked.value = event.nodeId
    }
    const button = (label: string, onClick: () => void, disabled = false) =>
      h('button', { type: 'button', onClick, disabled }, label)
    // Only on the full demo page, not in the Storybook frame.
    const extra = (label: string, onClick: () => void) =>
      h('button', { type: 'button', onClick, 'data-embed-hide': '' }, label)

    return () =>
      h('section', { class: 'vue-example' }, [
        h(
          'div',
          { class: 'controls', role: 'group', 'aria-label': 'Graph controls' },
          [
            button(
              'Add audit service',
              () => (graph.value = withAudit),
              graph.value === withAudit
            ),
            extra('Toggle theme', () => {
              theme.value = theme.value === 'light' ? 'contrast' : 'light'
            }),
            button('Select model', () => {
              selection.value = {
                selectedNodeIds: ['model'],
                selectedEdgeIds: []
              }
            }),
            extra('Fit to view', () =>
              graphRef.value?.fitToView({ padding: 48 })
            ),
            extra(narrow.value ? 'Widen graph' : 'Narrow graph', () => {
              narrow.value = !narrow.value
            }),
            extra(visible.value ? 'Unmount graph' : 'Mount graph', () => {
              visible.value = !visible.value
            })
          ]
        ),
        h(
          'p',
          {
            id: 'vue-status',
            ref: status,
            'aria-live': 'polite',
            'data-ready': lifecycle.value.ready,
            'data-destroyed': lifecycle.value.destroyed,
            'data-nodes': nodeCount.value,
            'data-theme': theme.value,
            'data-clicked': clicked.value ?? ''
          },
          [
            `${nodeCount.value} services. ${selectedLabel.value}`,
            clicked.value === null
              ? ''
              : ` Last clicked: ${String(clicked.value)}.`
          ]
        ),
        visible.value
          ? h(Graph, {
              ref: graphRef,
              class: [
                'graph-surface',
                narrow.value ? 'graph-surface--narrow' : ''
              ],
              graph: graph.value,
              layout,
              theme:
                themes[
                  theme.value === 'light' && dark.value ? 'dark' : theme.value
                ],
              fitToViewOnLayout: { padding: 40, extent: 'rendered' },
              selection: selection.value,
              'onUpdate:selection': (next: GraphSelectionState) => {
                selection.value = next
              },
              ariaLabel: 'Vue service graph example',
              tooltip: true,
              highlightNeighbors: true,
              highlightNeighborsOn: 'hover',
              onReady,
              onNodeClick
            })
          : h('p', { class: 'graph-placeholder' }, 'Graph unmounted.')
      ])
  }
})

createApp(App).mount('#app')
