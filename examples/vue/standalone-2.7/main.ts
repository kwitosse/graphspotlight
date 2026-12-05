import Vue from 'vue'
import type { RawGraph } from '@graphspotlight/core'
import {
  createGraphEngine,
  installGraphExtension,
  type GraphEngine
} from '@graphspotlight/engine'
import {
  attachGraphCompanion,
  attachGraphInput,
  createGraphExploration,
  type GraphDomInputHandle
} from '@graphspotlight/interactions'
import { createMinimapPlugin } from '@graphspotlight/layer-minimap'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

function graphAt(revision: number): RawGraph {
  return {
    nodes: [
      { id: 'source', position: { x: -100, y: 0 }, label: 'Source' },
      {
        id: 'target',
        position: { x: 100, y: 0 },
        label: revision ? 'Target ' + revision : 'Target'
      }
    ],
    edges: [
      { id: 'link', source: 'source', target: 'target', label: 'Depends on' }
    ]
  }
}

// Vue tracks presentation state. The graph resources and source graph stay
// outside the instance data() tree.
const runtimes = new WeakMap<
  Vue,
  {
    readonly engine: GraphEngine
    readonly input: GraphDomInputHandle
    readonly dispose: () => void
  }
>()

const GraphSurface = Vue.extend({
  props: {
    revision: { type: Number, required: true },
    compact: { type: Boolean, required: true }
  },
  data: () => ({ selected: 'No selection' }),
  render(h) {
    return h('section', [
      h('div', {
        ref: 'surface',
        class: 'graph',
        attrs: { role: 'img', tabindex: 0, 'aria-label': 'Relationship graph' }
      }),
      h('p', [
        h('output', { attrs: { 'aria-label': 'Selection' } }, this.selected)
      ]),
      h('div', { ref: 'items' })
    ])
  },
  mounted() {
    const surface = this.$refs.surface
    const items = this.$refs.items
    if (!(surface instanceof HTMLElement) || !(items instanceof HTMLElement))
      return
    // The app owns this container across successive GraphSurface instances.
    const overview = surface.ownerDocument.getElementById('overview')!
    const renderer = new CanvasGraphRenderer()
    const engine = createGraphEngine({
      graph: graphAt(this.revision),
      renderer,
      viewport: createViewport({ zoom: this.compact ? 0.65 : 1 })
    })
    const cleanup = [() => engine.destroy()]
    const dispose = () => {
      const errors: unknown[] = []
      for (const stop of cleanup.splice(0).reverse()) {
        try {
          stop()
        } catch (error) {
          errors.push(error)
        }
      }
      if (errors.length)
        throw new AggregateError(errors, 'Graph teardown failed.')
    }
    try {
      engine.mount(surface)
      const minimap = installGraphExtension(
        engine,
        createMinimapPlugin({
          renderer,
          container: overview,
          label: 'Relationship overview'
        })
      )
      cleanup.push(() => minimap.dispose())
      const exploration = createGraphExploration(engine, {
        subscribe(refresh) {
          const stopSource = engine.onAny(refresh)
          const stopView = engine.onAnyLifecycle((event) => {
            if (
              event.type === 'render:after' ||
              event.type === 'view:changed' ||
              event.type === 'view:error'
            )
              refresh()
          })
          return () => {
            stopSource()
            stopView()
          }
        }
      })
      cleanup.push(() => exploration.destroy())
      cleanup.push(
        attachGraphCompanion(items, exploration, {
          label: 'Relationship graph items',
          searchLabel: 'Search relationships'
        })
      )
      cleanup.push(
        exploration.subscribe(() => {
          const state = engine.getInteractionState()
          const ids = [...state.selectedNodeIds, ...state.selectedEdgeIds]
          this.selected = ids.length
            ? ids.map(String).join(', ')
            : 'No selection'
        })
      )
      const input = attachGraphInput(surface, engine, renderer, {
        policy: { regionSelection: { activation: 'shift' } },
        onSelectionChange: (selection) => {
          engine.setInteractionState({
            ...engine.getInteractionState(),
            ...selection
          })
          exploration.refresh()
        }
      })
      cleanup.push(input)
      runtimes.set(this, { engine, input, dispose })
    } catch (error) {
      dispose()
      throw error
    }
  },
  watch: {
    revision(revision: number) {
      runtimes.get(this)?.input.updateGraph(graphAt(revision))
    },
    compact(compact: boolean) {
      runtimes.get(this)?.engine.setViewport({ zoom: compact ? 0.65 : 1 })
    }
  },
  beforeDestroy() {
    const runtime = runtimes.get(this)
    runtimes.delete(this)
    runtime?.dispose()
  }
})

new Vue({
  data: () => ({ showGraph: true, revision: 0, compact: false }),
  render(h) {
    const button = (text: string, click: () => void) =>
      h('button', { attrs: { type: 'button' }, on: { click } }, text)
    return h('main', [
      h('h1', 'GraphSpotlight with Vue 2.7'),
      h('div', { class: 'actions' }, [
        button('Update graph', () => this.revision++),
        button(this.compact ? 'Closer view' : 'Wider view', () => {
          this.compact = !this.compact
        }),
        button(this.showGraph ? 'Unmount graph' : 'Mount graph', () => {
          this.showGraph = !this.showGraph
        })
      ]),
      this.showGraph
        ? h(GraphSurface, {
            props: { revision: this.revision, compact: this.compact }
          })
        : h('p', 'Graph unmounted')
    ])
  }
}).$mount('#app')
