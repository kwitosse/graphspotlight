import {
  computed,
  Directive,
  effect,
  inject,
  input,
  NgZone,
  OutputEmitterRef,
  reflectComponentType,
  signal,
  untracked,
  viewChild,
  type ElementRef,
  type Signal,
  type Type
} from '@angular/core'
import type {
  GraphEngine,
  GraphItemControlOptions
} from '@graphspotlight/engine'
import type { ControlHandle } from '@graphspotlight/engine/internal'

import { graphHosts, injectGraphEngine } from './host.js'
import { stackHost } from './panel.js'

// The components are not generic. `any` lets an app use its own records.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Engine = GraphEngine<any, any>

/** What the graph around a control takes care of. */
type Reports = GraphItemControlOptions & { onError(error: unknown): void }

/** What every control has. */
@Directive()
export abstract class EngineControl {
  /**
   * Only needed outside the graph: the engine from its `ready` output. The control
   * then stays where you put it.
   */
  readonly engine = input<Engine | null>()
}

/** A control that fills the `#element` of its template. */
@Directive()
export abstract class ElementControl extends EngineControl {
  protected readonly element =
    viewChild.required<ElementRef<HTMLElement>>('element')
}

/** A control in a corner of the graph, or where the app puts it. */
@Directive({
  host: {
    '[attr.data-position]': 'engine() === undefined ? position() : "static"'
  }
})
export abstract class CornerControl extends ElementControl {
  abstract readonly position: Signal<string>

  constructor() {
    super()
    stackHost(() => this.position())
  }
}

/**
 * The inputs and outputs for all options of a control. `onViewsChange` is the
 * output `viewsChange`. A component that lacks one does not compile.
 */
export type ControlFields<Options> = {
  readonly [
    Name in keyof Omit<
      Options,
      keyof Reports
    > as Name extends `on${infer Event}` ? Uncapitalize<Event> : Name
  ]-?: Name extends `on${string}`
    ? NonNullable<Options[Name]> extends (value: infer Value) => void
      ? OutputEmitterRef<Value>
      : never
    : Signal<Options[Name]>
}

/** Runs a listener where Angular notices what it changes. */
export function inZone(): <Result>(run: () => Result) => Result {
  const zone = inject(NgZone)
  return (run) => zone.run(run)
}

/** Reads the options from the inputs and outputs that Angular knows. */
function optionsReader(component: object): () => object {
  const run = inZone()
  const mirror = reflectComponentType(component.constructor as Type<unknown>)!
  const inputs = mirror.inputs.filter(({ propName }) => propName !== 'engine')
  return () => ({
    ...Object.fromEntries(
      inputs.map(({ propName }) => {
        const read = Reflect.get(component, propName) as Signal<unknown>
        return [propName, read()]
      })
    ),
    ...Object.fromEntries(
      mirror.outputs.map(({ propName }) => {
        const target: unknown = Reflect.get(component, propName)
        return [
          `on${propName.charAt(0).toUpperCase()}${propName.slice(1)}`,
          (value: unknown) =>
            run(() => {
              if (target instanceof OutputEmitterRef) target.emit(value)
            })
        ]
      })
    )
  })
}

/**
 * Connects a control of the engine with the lifetime of a component. Call it in
 * a field or constructor.
 */
export function useControl<Options, Attached extends ControlHandle<Options>>(
  engine: Signal<Engine | null | undefined>,
  options: () => Options,
  attach: (engine: Engine, options: Options) => Attached
): Signal<Attached | null> {
  const surrounding = injectGraphEngine()
  const source = computed(() => engine() ?? surrounding())
  const handle = signal<Attached | null>(null)
  const connected = (target: Engine): Options => {
    const host = graphHosts.get(target)
    const reports: Reports = {
      onViewportChange: (viewport) => host?.onViewportChange(viewport),
      onSelectionChange: (selection) => host?.onSelectionChange(selection),
      onError: (error) => host?.onError(error)
    }
    return { ...options(), ...reports }
  }
  // The controls call functions of the app. What they read is not a dependency
  // of these effects.
  effect((onCleanup) => {
    const target = source()
    if (!target) return
    untracked(() => {
      try {
        const attached = attach(target, connected(target))
        handle.set(attached)
        onCleanup(() => {
          handle.set(null)
          attached()
        })
      } catch (error) {
        graphHosts.get(target)?.onError(error)
      }
    })
  })
  effect(() => {
    const target = source()
    if (!target) return
    const next = connected(target)
    const current = handle()
    untracked(() => current?.update(next))
  })
  return handle.asReadonly()
}

/**
 * Connects a control that draws in the graph itself. `idle` answers its methods
 * while there is no graph.
 */
export function connect<
  Options extends object,
  Attached extends ControlHandle<Options>,
  Methods extends object
>(
  component: EngineControl & ControlFields<Options>,
  attach: (engine: Engine, options: Options) => Attached & Methods,
  idle: Methods,
  /** Changes options that Angular needs in another form. */
  adapt: (options: Options) => Options = (options) => options
): () => Methods {
  const read = optionsReader(component) as () => Options
  const handle = useControl(component.engine, () => adapt(read()), attach)
  return () => handle() ?? idle
}

/** Like `connect`, for a control that fills an element. */
export function connectElement<
  Options extends object,
  Attached extends ControlHandle<Options>,
  Methods extends object
>(
  component: ElementControl & ControlFields<Options>,
  attach: (
    element: HTMLElement,
    engine: Engine,
    options: Options
  ) => Attached & Methods,
  idle: Methods,
  adapt?: (options: Options) => Options
): () => Methods {
  return connect(
    component,
    (engine, options) =>
      attach(component['element']().nativeElement, engine, options),
    idle,
    adapt
  )
}

/** For a control without methods. */
export const NO_METHODS = {}
