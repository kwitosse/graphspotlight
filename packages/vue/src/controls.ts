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
  attachGraphLegend,
  attachGraphTimeline,
  installGraphExtension,
  type GraphControlsOptions,
  type GraphLegendOptions,
  type GraphTimelineHandle,
  type GraphTimelineOptions
} from '@graphspotlight/engine'
import {
  idleTimeline,
  missingLayersError,
  PANEL_MAX_HEIGHT,
  type ControlMethods
} from '@graphspotlight/engine/internal'
import {
  createMinimapPlugin,
  type MinimapAppearance,
  type MinimapPlugin
} from '@graphspotlight/layer-minimap'

import {
  defineControl,
  hiddenAtFirst,
  required,
  type Any,
  viewProp
} from './control.js'
import { panelStyle, type GraphPanelPosition } from './panel.js'
import { graphHosts, useGraphView } from './view.js'

export { GraphPanel, type GraphPanelPosition } from './panel.js'

interface CornerProps {
  /** Corner of the graph. */
  readonly position?: GraphPanelPosition
}

/**
 * Buttons that zoom in, zoom out and bring the whole graph into view. Put it
 * in the slot of `Graph`. Its own slot appears below the buttons.
 *
 * @experimental
 */
export const GraphControls = /* @__PURE__ */ defineControl<
  GraphControlsOptions,
  CornerProps
>({
  name: 'GraphControls',
  attach: attachGraphControls,
  props: { position: String },
  options: {
    orientation: String,
    showZoom: Boolean,
    showFitToView: Boolean,
    showMove: Boolean,
    showFullScreen: Boolean,
    fitOptions: Object,
    labels: Object
  },
  view: (props, slots) => ({
    render: (host) =>
      h(
        'div',
        { style: panelStyle(props.position ?? 'bottom-left') },
        hiddenAtFirst(host, slots.default?.())
      )
  })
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
    width: Number,
    height: Number,
    /** Accessible name. Defaults to `Graph overview`. */
    label: { type: String },
    /**
     * Colors and node drawing. By default, nodes keep their color and shape,
     * and everything else follows the theme of the graph.
     */
    appearance: { type: Object as PropType<MinimapAppearance<Any, Any>> }
  },
  setup(props) {
    const surrounding = useGraphView()
    const engine = computed(() => (props.view ?? surrounding)?.engine ?? null)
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

/**
 * Explains colors, sizes and lines. Put it in the slot of `Graph` and give it
 * your style scales or your own entries. Pointing at an entry highlights its
 * nodes or edges, and a click hides them. Works with every renderer.
 *
 * @experimental
 */
export const GraphLegend = /* @__PURE__ */ defineControl<
  GraphLegendOptions<Any, Any>,
  CornerProps
>({
  name: 'GraphLegend',
  attach: attachGraphLegend,
  props: { position: String },
  options: { sections: required(Array), label: String, labels: Object },
  view: (props) => ({
    render(host, { view }) {
      // A long legend scrolls inside the graph.
      const style: StyleValue = [
        panelStyle(props.position ?? 'top-right'),
        { display: 'flex', maxHeight: PANEL_MAX_HEIGHT }
      ]
      return h(
        'div',
        { style: view === undefined ? style : undefined },
        hiddenAtFirst(host)
      )
    }
  })
})

/** @experimental */
export type GraphTimelineExpose = ControlMethods<GraphTimelineHandle>

const TIMELINE_STYLE: StyleValue = {
  position: 'absolute',
  right: '12px',
  bottom: '12px',
  left: '12px',
  // Above the layers of the renderer.
  zIndex: 100
}

/**
 * A slider with a play button that shows the graph as it was at one moment, or
 * during a span with `selectSpan`. Put it in the slot of `Graph` and say when
 * nodes or edges exist. Nodes keep their places while others come and go. Works
 * with every renderer.
 *
 * @experimental
 */
export const GraphTimeline = /* @__PURE__ */ defineControl<
  GraphTimelineOptions<Any, Any>,
  object,
  GraphTimelineExpose
>({
  name: 'GraphTimeline',
  idle: idleTimeline,
  attach: attachGraphTimeline,
  options: {
    nodeTime: Function,
    edgeTime: Function,
    range: Array,
    step: Number,
    defaultTime: [Number, Date],
    selectSpan: Boolean,
    defaultSpan: Array,
    compareSelection: Boolean,
    autoPlay: Boolean,
    playDurationMs: Number,
    formatTime: Function,
    labels: Object,
    onTimeChange: 'event',
    onSpanChange: 'event',
    onPlayingChange: 'event'
  },
  view: () => ({
    render: (host, { view }) =>
      h(
        'div',
        { style: view === undefined ? TIMELINE_STYLE : undefined },
        hiddenAtFirst(host)
      )
  })
})
