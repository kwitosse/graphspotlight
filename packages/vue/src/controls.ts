import {
  computed,
  defineComponent,
  h,
  shallowRef,
  watch,
  type PropType,
  type StyleValue
} from 'vue'
import {
  attachGraphControls,
  installGraphExtension,
  type GraphControlsHandle,
  type GraphControlsOptions,
  type GraphControlTexts,
  type GraphEngineFitOptions
} from '@graphspotlight/engine'
import { missingLayersError } from '@graphspotlight/engine/internal'
import {
  createMinimapPlugin,
  type MinimapAppearance,
  type MinimapPlugin
} from '@graphspotlight/layer-minimap'

import type { GraphExpose } from './graph.js'
import { graphHosts, useGraphView } from './view.js'

/** @experimental */
export type GraphPanelPosition =
  'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

function panelStyle(position: GraphPanelPosition): StyleValue {
  const [vertical, horizontal] = position.split('-') as [
    'top' | 'bottom',
    'left' | 'right'
  ]
  return {
    position: 'absolute',
    [vertical]: '12px',
    [horizontal]: '12px',
    // Above the layers of the renderer.
    zIndex: 100
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any -- Vue components are not generic at runtime. */
const viewProp = {
  /** Only needed outside `Graph`: the view from its `ready` event. */
  view: { type: Object as PropType<GraphExpose<any, any> | null> }
}
/* eslint-enable @typescript-eslint/no-explicit-any */

function useEngine(props: { readonly view?: GraphExpose | null }) {
  const surrounding = useGraphView()
  return computed(() => (props.view ?? surrounding)?.engine ?? null)
}

/**
 * Places your own content in a corner, inside `Graph` and above the drawing.
 *
 * @experimental
 */
export const GraphPanel = /* @__PURE__ */ defineComponent({
  name: 'GraphPanel',
  props: {
    /** Corner of the graph. */
    position: {
      type: String as PropType<GraphPanelPosition>,
      default: 'top-left'
    }
  },
  setup(props, { slots }) {
    return () =>
      h('div', { style: panelStyle(props.position) }, slots.default?.())
  }
})

/**
 * Buttons that zoom in, zoom out and bring the whole graph into view. Put it
 * in the slot of `Graph`. Its own slot appears below the buttons.
 *
 * @experimental
 */
export const GraphControls = /* @__PURE__ */ defineComponent({
  name: 'GraphControls',
  props: {
    ...viewProp,
    position: {
      type: String as PropType<GraphPanelPosition>,
      default: 'bottom-left'
    },
    orientation: {
      type: String as PropType<'vertical' | 'horizontal'>,
      default: 'vertical'
    },
    showZoom: { type: Boolean, default: true },
    showFitToView: { type: Boolean, default: true },
    /** Defaults to the rendered graph with some padding. */
    fitOptions: { type: Object as PropType<GraphEngineFitOptions> },
    /** Translate the names that screen readers announce. */
    labels: { type: Object as PropType<GraphControlTexts> }
  },
  setup(props, { slots }) {
    const engine = useEngine(props)
    const host = shallowRef<HTMLElement | null>(null)
    let handle: GraphControlsHandle | null = null
    const options = (): GraphControlsOptions => ({
      orientation: props.orientation,
      showZoom: props.showZoom,
      showFitToView: props.showFitToView,
      fitOptions: props.fitOptions,
      labels: props.labels,
      onViewportChange: (viewport) => {
        if (engine.value !== null)
          graphHosts.get(engine.value)?.onViewportChange(viewport)
      }
    })
    watch(
      [host, engine],
      ([element, source], _previous, onCleanup) => {
        if (element === null || source === null) return
        const attached = attachGraphControls(element, source, options())
        handle = attached
        onCleanup(() => {
          handle = null
          attached()
        })
      },
      { flush: 'post' }
    )
    watch(options, (next) => handle?.update(next))
    return () =>
      h('div', { style: panelStyle(props.position) }, [
        // Hidden until the graph is there.
        h('div', { ref: host, style: 'display:none' }, slots.default?.())
      ])
  }
})

const DEFAULT_APPEARANCE: MinimapAppearance = { nodeMode: 'graph' }

/**
 * A small overview with the visible area. People drag in it to move the
 * camera. Put it in the slot of `Graph`. It needs the Canvas renderer and
 * emits `error` on the graph with the WebGL renderer.
 *
 * @experimental
 */
export const GraphMinimap = /* @__PURE__ */ defineComponent({
  name: 'GraphMinimap',
  props: {
    ...viewProp,
    position: {
      type: String as PropType<GraphPanelPosition>,
      default: 'bottom-right'
    },
    width: { type: Number, default: 180 },
    height: { type: Number, default: 120 },
    /** Accessible name. Defaults to `Graph overview`. */
    label: { type: String },
    /**
     * Colors and node drawing. By default, nodes keep their color and shape,
     * and everything else follows the theme of the graph.
     */
    /* eslint-disable @typescript-eslint/no-explicit-any -- See above. */
    appearance: { type: Object as PropType<MinimapAppearance<any, any>> }
    /* eslint-enable @typescript-eslint/no-explicit-any */
  },
  setup(props) {
    const engine = useEngine(props)
    const container = shallowRef<HTMLElement | null>(null)
    let plugin: MinimapPlugin | null = null
    const appearance = () => props.appearance ?? DEFAULT_APPEARANCE
    watch(
      () =>
        [
          container.value,
          engine.value,
          props.width,
          props.height,
          props.label
        ] as const,
      ([element, source, width, height, label], _previous, onCleanup) => {
        const host = source && graphHosts.get(source)
        if (!element || !host) return
        if (host.layers === null) {
          host.onError(missingLayersError('GraphMinimap'))
          return
        }
        const installed = createMinimapPlugin({
          renderer: host.layers,
          container: element,
          width,
          height,
          label,
          compact: true,
          appearance: appearance(),
          onViewportChange: (viewport) => host.onViewportChange(viewport)
        })
        const handle = installGraphExtension(source, installed)
        plugin = installed
        onCleanup(() => {
          plugin = null
          handle.dispose()
        })
      },
      { flush: 'post' }
    )
    watch(appearance, (next) => plugin?.setAppearance(next))
    return () =>
      h('div', { style: panelStyle(props.position) }, [
        h('div', { ref: container })
      ])
  }
})
