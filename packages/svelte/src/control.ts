import type { Snippet } from 'svelte'
import type { GraphEngine } from '@graphspotlight/engine'
import type { ControlHandle } from '@graphspotlight/engine/internal'
import type { GraphControlProps, GraphPanelPosition } from './props.js'

/** Where the element of a control goes. */
export type ControlPlace =
  | {
      readonly kind: 'corner'
      readonly corner: GraphPanelPosition | 'top' | 'bottom'
      readonly style?: string
      /** Stays in the corner outside of `Graph` too. */
      readonly always?: boolean
    }
  /** A plain element, with this style. */
  | { readonly kind: 'element'; readonly style?: string }
  /** The control draws in the graph itself. */
  | { readonly kind: 'none' }

/** The props of `Control.svelte`, which every control of the engine uses. */
export interface ControlProps<
  Options,
  Attached extends ControlHandle<Options>
> {
  readonly props: GraphControlProps & {
    readonly position?: string
    readonly class?: string
    readonly style?: string
  }
  attach(element: HTMLElement, engine: GraphEngine, options: Options): Attached
  readonly place: ControlPlace
  /** Options that depend on the content or on what the control reports. */
  adapt?(options: Options): Options
  /** Style of the inner element, which the control fills. */
  readonly hidden?: string
  readonly content?: Snippet
}

const NOT_OPTIONS = new Set(['engine', 'class', 'style', 'children'])

/** The options of the engine among the props. `onviewsChange` is `onViewsChange`. */
export function readOptions(props: object): object {
  return Object.fromEntries(
    Object.entries(props)
      .filter(([name]) => !NOT_OPTIONS.has(name))
      .map(([name, value]) => [
        name.startsWith('on')
          ? `on${name.charAt(2).toUpperCase()}${name.slice(3)}`
          : name,
        value
      ])
  )
}
