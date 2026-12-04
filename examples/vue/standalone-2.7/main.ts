import Vue from 'vue'
import type { RawGraph } from '@graphspotlight/core'
import { createGraphEngine, type GraphEngine } from '@graphspotlight/engine'
import {
  attachGraphInput,
  type GraphDomInputHandle
} from '@graphspotlight/interactions'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

// Map reactive input to fresh graph records and independent data payloads here.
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
    edges: [{ id: 'link', source: 'source', target: 'target' }]
  }
}

// Vue tracks presentation state. The graph resources and source graph stay
// outside the instance data() tree.
const runtimes = new WeakMap<
  Vue,
  { readonly engine: GraphEngine; readonly detachInput: GraphDomInputHandle }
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
      ])
    ])
  },
  mounted() {
    const surface = this.$refs.surface
    if (!(surface instanceof HTMLElement)) return
    const renderer = new CanvasGraphRenderer()
    const engine = createGraphEngine({
      graph: graphAt(this.revision),
      renderer,
      viewport: createViewport({ zoom: this.compact ? 0.65 : 1 })
    })
    try {
      engine.mount(surface)
      const detachInput = attachGraphInput(surface, engine, renderer, {
        policy: { regionSelection: { activation: 'shift' } },
        onSelectionChange: (selection) => {
          engine.setInteractionState({
            ...engine.getInteractionState(),
            ...selection
          })
          const ids = [
            ...selection.selectedNodeIds,
            ...selection.selectedEdgeIds
          ]
          this.selected = ids.length
            ? ids.map(String).join(', ')
            : 'No selection'
        }
      })
      runtimes.set(this, { engine, detachInput })
    } catch (error) {
      engine.destroy()
      throw error
    }
  },
  watch: {
    revision(revision: number) {
      runtimes.get(this)?.detachInput.updateGraph(graphAt(revision))
    },
    compact(compact: boolean) {
      runtimes.get(this)?.engine.setViewport({ zoom: compact ? 0.65 : 1 })
    }
  },
  beforeDestroy() {
    const runtime = runtimes.get(this)
    runtimes.delete(this)
    if (!runtime) return
    try {
      runtime.detachInput()
    } finally {
      runtime.engine.destroy()
    }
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
