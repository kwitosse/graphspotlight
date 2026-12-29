import {
  defineComponent,
  h,
  onBeforeUnmount,
  onMounted,
  shallowRef,
  type PropType,
  type SlotsType,
  type VNodeChild
} from 'vue'
import type {
  GraphEdgeContentItem,
  GraphEdgeContentOptions,
  GraphEdgeLineItem,
  GraphEdgeLineOptions
} from '@graphspotlight/engine'
import {
  CARD_AREA_STYLE,
  CARD_LAYER_STYLE,
  createEdgeContentHost,
  createEdgeLineHost,
  LINE_AREA_STYLE,
  LINE_LAYER_STYLE,
  type EdgeContentEntry,
  type EdgeContentHost
} from '@graphspotlight/engine/internal'

import { useControl, viewProp, type Handle } from './explore.js'

/* eslint-disable @typescript-eslint/no-explicit-any -- Vue components are not generic at runtime. */
type Edge = GraphEdgeContentItem<any>
type Line = GraphEdgeLineItem<any>
type Options = GraphEdgeContentOptions<any>
type LineOptions = GraphEdgeLineOptions<any>
/* eslint-enable @typescript-eslint/no-explicit-any */

/** One component per edge, so that a change on one edge renders only that one. */
const Content = /* @__PURE__ */ defineComponent({
  name: 'GraphEdgeContentItem',
  props: {
    host: {
      type: Object as PropType<EdgeContentHost>,
      required: true as const
    },
    entry: {
      type: Object as PropType<EdgeContentEntry>,
      required: true as const
    },
    isLine: { type: Boolean, default: false },
    content: {
      type: Function as PropType<(edge: Line) => VNodeChild>,
      required: true as const
    }
  },
  setup(props) {
    const element = shallowRef<HTMLElement | SVGGElement | null>(null)
    let detach: (() => void) | undefined
    onMounted(() => {
      detach = props.host.attachItem(props.entry.key, element.value!)
    })
    onBeforeUnmount(() => detach?.())
    return () =>
      h(props.isLine ? 'g' : 'div', { ref: element }, [
        // Entries of lines have the course as well.
        props.content(props.entry.edge as Line)
      ])
  }
})

/**
 * Your own content on edges, for example a button, a badge or a field. Its slot
 * gets the `edge`. It follows the line when the camera or a node moves. A click
 * on it is a click on the edge, except on its buttons, links and fields. Put it
 * in the slot of `Graph`, more than once for content at several places of a line.
 *
 * The drawn name of an edge with content is hidden. Exported images do not
 * contain the content. Works with Canvas and WebGL.
 *
 * @experimental
 */
export const GraphEdgeContent = /* @__PURE__ */ defineComponent({
  name: 'GraphEdgeContent',
  props: {
    ...viewProp,
    /** Which edges have content. The others keep their name. Defaults to all. */
    when: { type: Function as PropType<(edge: Edge) => boolean> },
    /** From 0 at the source to 1 at the target. Defaults to 0.5. */
    at: { type: Number },
    /** Keeps the size of the content while people zoom. */
    fixedSize: { type: Boolean, default: false },
    /** Draws the name of an edge although it has content. */
    keepLabel: { type: Boolean, default: false },
    /** No content below this zoom. Defaults to 0.3, and to 0 with `fixedSize`. */
    minZoom: { type: Number }
  },
  slots: Object as SlotsType<{ default?: { edge: Edge } }>,
  setup(props, { slots }) {
    const entries = shallowRef<readonly EdgeContentEntry[]>([])
    const contents = createEdgeContentHost((next) => {
      entries.value = next
    })
    const { host } = useControl<Options, Handle<Options>>(
      props,
      () => ({
        when: props.when,
        at: props.at,
        fixedSize: props.fixedSize,
        keepLabel: props.keepLabel,
        minZoom: props.minZoom
      }),
      (engine, options, layer) =>
        contents.connect(engine as never, layer, options)
    )
    return () => {
      const content = (edge: Edge) => slots.default?.({ edge })
      return h('div', { style: CARD_AREA_STYLE }, [
        h(
          'div',
          { ref: host, style: CARD_LAYER_STYLE },
          entries.value.map((entry) =>
            h(Content, { key: entry.key, host: contents, entry, content })
          )
        )
      ])
    }
  }
})

/**
 * Your own SVG elements as the lines of edges. Its slot gets the `edge` with its
 * `path` and both ends. The lines lie below the nodes and follow them. Hovering,
 * clicking and the keyboard work as with drawn lines. Put it in the slot of
 * `Graph`, with `GraphEdgeContent` next to it for HTML such as buttons.
 *
 * Exported images show ordinary lines instead. Works with Canvas and WebGL.
 *
 * @experimental
 */
export const GraphEdgeLine = /* @__PURE__ */ defineComponent({
  name: 'GraphEdgeLine',
  props: {
    ...viewProp,
    /** Which edges you draw. The graph draws the others. Defaults to all. */
    when: { type: Function as PropType<(edge: Edge) => boolean> },
    /** Ordinary lines below this zoom. Defaults to 0.3. */
    minZoom: { type: Number }
  },
  slots: Object as SlotsType<{ default?: { edge: Line } }>,
  setup(props, { slots }) {
    const entries = shallowRef<readonly EdgeContentEntry[]>([])
    const lines = createEdgeLineHost((next) => {
      entries.value = next
    }) as unknown as EdgeContentHost
    const { host } = useControl<LineOptions, Handle<LineOptions>>(
      props,
      () => ({ when: props.when, minZoom: props.minZoom }),
      (engine, options, layer) => lines.connect(engine as never, layer, options)
    )
    return () => {
      const content = (edge: Line) => slots.default?.({ edge })
      return h('div', { style: LINE_AREA_STYLE, 'aria-hidden': true }, [
        h(
          'svg',
          { ref: host, style: LINE_LAYER_STYLE },
          entries.value.map((entry) =>
            h(Content, {
              key: entry.key,
              host: lines,
              entry,
              isLine: true,
              content
            })
          )
        )
      ])
    }
  }
})
