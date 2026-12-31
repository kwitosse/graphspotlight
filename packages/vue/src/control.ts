import {
  computed,
  defineComponent,
  h,
  shallowRef,
  watch,
  type ComponentPublicInstance,
  type PropType,
  type Slots,
  type VNode,
  type VNodeArrayChildren,
  type VNodeRef
} from 'vue'
import type {
  GraphEngine,
  GraphItemControlOptions
} from '@graphspotlight/engine'
import {
  forwardMethods,
  LIST_PANEL_Z_INDEX,
  type ControlHandle
} from '@graphspotlight/engine/internal'

import type { GraphExpose } from './graph.js'
import { GraphPanel, type GraphPanelPosition } from './panel.js'
import { graphHosts, useGraphView } from './view.js'

/* eslint-disable @typescript-eslint/no-explicit-any -- Vue components are not generic at runtime. */
export type Any = any
/* eslint-enable @typescript-eslint/no-explicit-any */
export type Engine = GraphEngine<Any, Any>

/** What the graph around a control takes care of. */
type Reports = keyof GraphItemControlOptions | 'onError'
type Listener = `on${Capitalize<string>}`

/** The options of the engine are the props. A listener `onResult` is `@result`. */
export interface ViewProps {
  /**
   * Only needed outside `Graph`: the view from its `ready` event. The control
   * then stays where you put it.
   */
  readonly view?: GraphExpose<Any, Any> | null
}

export const viewProp = {
  /**
   * Only needed outside `Graph`: the view from its `ready` event. The control
   * then stays where you put it.
   */
  view: { type: Object as PropType<ViewProps['view']> }
}

/**
 * How Vue reads each option: its runtime type, `event` for a listener, and `slot`
 * for what comes from a slot instead. A missing option is a compile error.
 */
type Description<Options> = {
  readonly [Name in keyof Omit<Options, Reports>]-?: Name extends Listener
    ? 'event'
    : | 'slot'
      | (undefined extends Options[Name]
          ? PropType<unknown>
          : { readonly type: PropType<unknown>; readonly required: true })
}

/** What draws a control: an element for the engine and what is around it. */
export interface ControlView<Options, Given = Options> {
  /** Options that depend on the slots or on what the control reports. */
  adapt?(options: Given): Options
  render(host: VNodeRef, props: ViewProps): VNode
}

interface Definition<Options, Props, Methods, Given> {
  readonly name: string
  readonly options: Description<Given>
  /** Props that only the view reads. */
  readonly props?: { readonly [Name in keyof Props]-?: PropType<unknown> }
  /** What the methods of the control do before there is a graph. */
  readonly idle?: Methods
  attach(
    element: HTMLElement,
    engine: Engine,
    options: Options
  ): (ControlHandle<Options> & Methods) | undefined
  readonly view: (
    props: Readonly<Props>,
    slots: Slots,
    methods: Methods
  ) => ControlView<Options, Given>
}

type ControlProps<Options, Props> = Omit<Options, Reports> & Props & ViewProps

/** A component, typed without the internals of one version of Vue. */
export type GraphControlComponent<
  Props,
  Methods = object,
  SlotProps = object
> = new () => ComponentPublicInstance<Props, Methods> & {
  readonly $slots: {
    readonly [Name in keyof SlotProps]?: (props: SlotProps[Name]) => VNode[]
  }
}

/** Whether an option is a function that Vue calls through `emit`. */
const isEvent = ([, type]: readonly [string, unknown]) => type === 'event'
const isProp = ([, type]: readonly [string, unknown]) =>
  type !== 'event' && type !== 'slot'
const toEvent = (listener: string) =>
  listener.charAt(2).toLowerCase() + listener.slice(3)

/** Connects a control of the engine with the lifetime of a component. */
export function useControl<
  Options extends object,
  Attached extends ControlHandle<Options>
>(
  props: ViewProps,
  read: () => Options,
  attach: (
    element: HTMLElement,
    engine: Engine,
    options: Options
  ) => Attached | undefined
) {
  const surrounding = useGraphView()
  const engine = computed(() => (props.view ?? surrounding)?.engine ?? null)
  const host = shallowRef<HTMLElement | null>(null)
  let handle: Attached | null = null
  const graph = () => engine.value && graphHosts.get(engine.value)
  const reports: Required<GraphItemControlOptions> & {
    onError(error: unknown): void
  } = {
    onViewportChange: (viewport) => graph()?.onViewportChange(viewport),
    onSelectionChange: (selection) => graph()?.onSelectionChange(selection),
    onError: (error) => graph()?.onError(error)
  }
  watch(
    [host, engine],
    ([element, source], _previous, onCleanup) => {
      if (!element || !source) return
      try {
        const attached = attach(element, source, { ...read(), ...reports })
        if (!attached) return
        handle = attached
        onCleanup(() => {
          handle = null
          attached()
        })
      } catch (error) {
        reports.onError(error)
      }
    },
    { flush: 'post' }
  )
  watch(read, (next) => handle?.update({ ...next, ...reports }))
  return { host, current: () => handle }
}

/** Makes a component from a control of the engine. */
export function defineControl<
  Options extends object,
  Props extends object = object,
  Methods extends object = object,
  SlotProps extends object = object,
  Given extends object = Options
>({
  name,
  options: description,
  props: ownProps,
  idle,
  attach,
  view: createView
}: Definition<Options, Props, Methods, Given>): GraphControlComponent<
  ControlProps<Given, Props>,
  Methods,
  SlotProps
> {
  const entries = Object.entries(description)
  const optionNames = entries.filter(isProp).map(([option]) => option)
  const listeners = entries.filter(isEvent).map(([option]) => option)
  const props = Object.fromEntries(
    [
      ...entries.filter(isProp),
      ...Object.entries(ownProps ?? {}),
      ['view', Object]
    ].map(([prop, type]) => [
      prop,
      // Vue reads a missing boolean as false. The engine knows the defaults.
      { default: undefined, ...(isDescribed(type) ? type : { type }) }
    ])
  )
  return defineComponent({
    name,
    props,
    emits: listeners.map(toEvent),
    setup(given, { emit, expose, slots }) {
      const own = given as unknown as Readonly<Props> & ViewProps
      const methods = forwardMethods(idle ?? ({} as Methods), () => current())
      const { adapt, render } = createView(own, slots, methods)
      const emitters = Object.fromEntries(
        listeners.map((listener) => [
          listener,
          (...values: unknown[]) => emit(toEvent(listener), ...values)
        ])
      )
      const read = (): Options => {
        const options = {
          ...Object.fromEntries(
            optionNames.map((option) => [option, Reflect.get(given, option)])
          ),
          ...emitters
        } as Given
        // Without `adapt`, both types are the same.
        return adapt ? adapt(options) : (options as object as Options)
      }
      const { host, current } = useControl(own, read, attach)
      expose(methods)
      return () => render(host, own)
    }
  }) as unknown as GraphControlComponent<
    ControlProps<Given, Props>,
    Methods,
    SlotProps
  >
}

const isDescribed = (type: unknown): type is object =>
  typeof type === 'object' && type !== null && !Array.isArray(type)

/** A prop that people have to pass. */
export const required = (type: PropType<unknown>) =>
  ({ type, required: true }) as const

export interface PlacedProps<Extra extends string = never> {
  /**
   * Corner of the graph, or `static` to leave the control where you put it, for
   * example in a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'static' | Extra
}

/** The middle of an edge, for a panel in its left corner. */
const CENTERED = 'right:12px;width:fit-content;margin:0 auto'
/** An open list covers the details. */
const LIST = `z-index:${LIST_PANEL_Z_INDEX}`

/** A control in a corner of the graph, or where the app puts it. */
export const inCorner =
  <Edge extends 'top' | 'bottom' = never>(
    fallback: GraphPanelPosition | Edge,
    style = LIST
  ) =>
  (props: Readonly<PlacedProps<Edge>>): ControlView<Any> => ({
    render(host, { view }) {
      const position = props.position ?? fallback
      const content = () => h('div', { ref: host })
      if (position === 'static' || view !== undefined)
        return h('div', content())
      return position === 'top' || position === 'bottom'
        ? h(
            GraphPanel,
            { position: `${position}-left`, style: `${style};${CENTERED}` },
            content
          )
        : h(GraphPanel, { position, style }, content)
    }
  })

/** A control that draws in the graph itself. */
export const inGraph = (): ControlView<Any> => ({
  render: (host) => h('div', { ref: host, hidden: true })
})

/** A control that fills the place next to the graph. */
export const besideGraph = (): ControlView<Any> => ({
  render: (host) => h('div', { style: 'height:100%' }, h('div', { ref: host }))
})

/** An element that stays hidden until the control has something to show. */
export const hiddenAtFirst = (
  host: VNodeRef,
  content?: VNodeArrayChildren
): VNode => h('div', { ref: host, style: 'display:none' }, content)
