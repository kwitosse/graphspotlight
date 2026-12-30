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
  type GraphControlsHandle,
  type GraphControlsOptions,
  type GraphControlTexts,
  type GraphEngineFitOptions,
  type GraphLegendHandle,
  type GraphLegendOptions,
  type GraphLegendTexts,
  type GraphTime,
  type GraphTimelineHandle,
  type GraphTimelineOptions,
  type GraphTimelineTexts
} from '@graphspotlight/engine'
import {
  missingLayersError,
  PANEL_BOTTOM,
  PANEL_MAX_HEIGHT,
  PANEL_TOP,
  placePanel
} from '@graphspotlight/engine/internal'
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
    // A timeline and other panels in the same corner move it further in.
    [vertical]: vertical === 'top' ? PANEL_TOP : PANEL_BOTTOM,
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
 * Panels in the same corner stand below each other.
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
    const element = shallowRef<HTMLElement | null>(null)
    const engine = useEngine({})
    watch(
      [element, () => props.position, engine] as const,
      ([panel, position, current], _previous, onCleanup) => {
        if (panel)
          onCleanup(
            placePanel(
              panel,
              () => (position.startsWith('top') ? 'top' : 'bottom'),
              current
            )
          )
      },
      { flush: 'post' }
    )
    return () =>
      h(
        'div',
        { ref: element, style: panelStyle(props.position) },
        slots.default?.()
      )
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
    /**
     * Adds a button that moves the selected nodes without dragging: press it,
     * then click their new place.
     */
    showMove: { type: Boolean, default: false },
    /**
     * Adds a button that shows the graph in full screen. It is missing where
     * the browser cannot do that, as on iPhones.
     */
    showFullScreen: { type: Boolean, default: false },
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
      showMove: props.showMove,
      showFullScreen: props.showFullScreen,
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

/* eslint-disable @typescript-eslint/no-explicit-any -- See above. */
type LegendOptions = GraphLegendOptions<any, any>
type TimelineOptions = GraphTimelineOptions<any, any>
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * Explains colors, sizes and lines. Put it in the slot of `Graph` and give it
 * your style scales or your own entries. Pointing at an entry highlights its
 * nodes or edges, and a click hides them. Works with every renderer.
 *
 * @experimental
 */
export const GraphLegend = /* @__PURE__ */ defineComponent({
  name: 'GraphLegend',
  props: {
    /**
     * Only needed outside `Graph`: the view from its `ready` event. The legend
     * then stays where you put it.
     */
    view: viewProp.view,
    position: {
      type: String as PropType<GraphPanelPosition>,
      default: 'top-right'
    },
    sections: {
      type: Array as unknown as PropType<LegendOptions['sections']>,
      required: true
    },
    /** Name that screen readers announce. Defaults to `Legend`. */
    label: { type: String },
    /** Translate the names of the handles at a range of colors. */
    labels: { type: Object as PropType<GraphLegendTexts> }
  },
  setup(props) {
    const engine = useEngine(props)
    const host = shallowRef<HTMLElement | null>(null)
    let handle: GraphLegendHandle | null = null
    const options = (): LegendOptions => ({
      sections: props.sections,
      label: props.label,
      labels: props.labels,
      onError: (error) => {
        if (engine.value !== null) graphHosts.get(engine.value)?.onError(error)
      }
    })
    watch(
      [host, engine],
      ([element, source], _previous, onCleanup) => {
        if (element === null || source === null) return
        const attached = attachGraphLegend(element, source, options())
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
      h(
        'div',
        {
          // A long legend scrolls inside the graph.
          style:
            props.view === undefined
              ? [
                  panelStyle(props.position),
                  { display: 'flex', maxHeight: PANEL_MAX_HEIGHT }
                ]
              : undefined
        },
        // Hidden until the graph is there.
        h('div', { ref: host, style: 'display:none' })
      )
  }
})

/**
 * Imperative handle exposed through a template ref (`ref="timeline"`).
 *
 * @experimental
 */
export interface GraphTimelineExpose {
  /** Starts again from the beginning when the end is reached. */
  play(): void
  pause(): void
  isPlaying(): boolean
  /** Null while no item has a time. With `selectSpan`, the end of the span. */
  getTime(): number | null
  setTime(time: GraphTime): void
  /** Null without `selectSpan`, and while no item has a time. */
  getSpan(): readonly [number, number] | null
  /** Does nothing without `selectSpan`. */
  setSpan(span: readonly [GraphTime, GraphTime]): void
}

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
export const GraphTimeline = /* @__PURE__ */ defineComponent({
  name: 'GraphTimeline',
  props: {
    /**
     * Only needed outside `Graph`: the view from its `ready` event. The
     * timeline then stays where you put it.
     */
    view: viewProp.view,
    /**
     * When a node exists. Without it, or without a value, a node exists as long
     * as one of its edges that has a time.
     */
    nodeTime: { type: Function as PropType<TimelineOptions['nodeTime']> },
    /**
     * When an edge exists. It never shows without both of its nodes. Without a
     * value, it exists as long as both nodes do.
     */
    edgeTime: { type: Function as PropType<TimelineOptions['edgeTime']> },
    /** Defaults to the first and the last moment in the data. */
    range: { type: Array as unknown as PropType<TimelineOptions['range']> },
    /**
     * Moves in steps of this size, in milliseconds for dates. Years and other
     * whole numbers move in steps of one.
     */
    step: { type: Number },
    /** Where it starts. Defaults to the end, or to the start with `autoPlay`. */
    defaultTime: { type: [Number, Date] as PropType<GraphTime> },
    /**
     * Shows everything between two moments instead of one moment. Two handles
     * set the start and the end, and dragging between them moves both.
     */
    selectSpan: { type: Boolean, default: false },
    /** Where the span starts and ends. Defaults to everything. */
    defaultSpan: {
      type: Array as unknown as PropType<TimelineOptions['defaultSpan']>
    },
    /** Adds bars for the selected nodes, their edges and the selected edges. */
    compareSelection: { type: Boolean, default: false },
    /**
     * Plays once the graph is arranged. Stays off for people who asked their
     * system for less motion.
     */
    autoPlay: { type: Boolean, default: false },
    /** Time to play the whole range. Defaults to 15 seconds. */
    playDurationMs: { type: Number },
    /** Text for a moment. Defaults to a date in the language of the browser. */
    formatTime: { type: Function as PropType<TimelineOptions['formatTime']> },
    /** Translate the names that screen readers announce. */
    labels: { type: Object as PropType<GraphTimelineTexts> }
  },
  /* eslint-disable @typescript-eslint/no-unused-vars */
  emits: {
    /**
     * Dates arrive in milliseconds, so use `new Date(time)`. With `selectSpan`,
     * use `spanChange`.
     */
    timeChange: (_time: number) => true,
    /** The start and the end with `selectSpan`. Both are included. */
    spanChange: (_span: readonly [number, number]) => true,
    playingChange: (_playing: boolean) => true
  },
  /* eslint-enable @typescript-eslint/no-unused-vars */
  setup(props, { emit, expose }) {
    const engine = useEngine(props)
    const host = shallowRef<HTMLElement | null>(null)
    let handle: GraphTimelineHandle | null = null
    const report = (error: unknown) => {
      if (engine.value !== null) graphHosts.get(engine.value)?.onError(error)
    }
    const options = (): TimelineOptions => ({
      nodeTime: props.nodeTime,
      edgeTime: props.edgeTime,
      range: props.range,
      step: props.step,
      defaultTime: props.defaultTime,
      selectSpan: props.selectSpan,
      defaultSpan: props.defaultSpan,
      compareSelection: props.compareSelection,
      autoPlay: props.autoPlay,
      playDurationMs: props.playDurationMs,
      formatTime: props.formatTime,
      labels: props.labels,
      onTimeChange: (time) => emit('timeChange', time),
      onSpanChange: (span) => emit('spanChange', span),
      onPlayingChange: (playing) => emit('playingChange', playing),
      onError: report
    })
    watch(
      [host, engine],
      ([element, source], _previous, onCleanup) => {
        if (element === null || source === null) return
        try {
          const attached = attachGraphTimeline(element, source, options())
          handle = attached
          onCleanup(() => {
            handle = null
            attached()
          })
        } catch (error) {
          report(error)
        }
      },
      { flush: 'post' }
    )
    watch(options, (next) => handle?.update(next))
    expose({
      play: () => handle?.play(),
      pause: () => handle?.pause(),
      isPlaying: () => handle?.isPlaying() ?? false,
      getTime: () => handle?.getTime() ?? null,
      setTime: (time) => handle?.setTime(time),
      getSpan: () => handle?.getSpan() ?? null,
      setSpan: (span) => handle?.setSpan(span)
    } satisfies GraphTimelineExpose)
    return () =>
      h(
        'div',
        { style: props.view === undefined ? TIMELINE_STYLE : undefined },
        // Hidden until the graph is there.
        h('div', { ref: host, style: 'display:none' })
      )
  }
})
