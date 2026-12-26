import { createElement, type ComponentType } from 'react'
import type {
  EdgeOverlayContent,
  EdgeOverlayContext,
  EdgeOverlayLayerOptions,
  EdgeOverlayVisual,
  HtmlGraphLayer
} from '@graphspotlight/renderer'
import { createEdgeOverlayLayer } from '@graphspotlight/renderer/internal'
import type { GraphHtmlReactRoot } from './html-nodes.js'

export type ReactEdgeOverlayVisual<N = unknown, E = unknown> = {
  readonly anchor?: number
  readonly component: ComponentType<EdgeOverlayContext<N, E>>
} & (
  | { readonly kind: 'html'; readonly interactive?: boolean }
  | { readonly kind: 'svg' }
)

export interface ReactEdgeOverlayLayerOptions<
  N = unknown,
  E = unknown
> extends Omit<EdgeOverlayLayerOptions<N, E>, 'overlay' | 'override'> {
  readonly createRoot: (element: Element) => GraphHtmlReactRoot
  readonly overlay?: ReactEdgeOverlayVisual<N, E>
  readonly override?: (
    ...args: Parameters<NonNullable<EdgeOverlayLayerOptions<N, E>['override']>>
  ) => ReactEdgeOverlayVisual<N, E> | null | undefined
}

/** Use with a Canvas renderer factory and a named `Graph role="group"`. */
export function createReactEdgeOverlayLayer<N = unknown, E = unknown>(
  options: ReactEdgeOverlayLayerOptions<N, E>
): HtmlGraphLayer<N, E> {
  const { createRoot, overlay, override, ...shared } = options
  const mountByComponent = new WeakMap<
    ComponentType<EdgeOverlayContext<N, E>>,
    (
      host: Element,
      context: EdgeOverlayContext<N, E>
    ) => EdgeOverlayContent<N, E>
  >()

  function adapt(
    visual: ReactEdgeOverlayVisual<N, E>
  ): EdgeOverlayVisual<N, E> {
    const { component } = visual
    let mount = mountByComponent.get(component)
    if (!mount) {
      mount = (host: Element, context: EdgeOverlayContext<N, E>) => {
        const root = createRoot(host)
        const render = (next: EdgeOverlayContext<N, E>) =>
          root.render(createElement(component, next))
        try {
          render(context)
        } catch (error) {
          root.unmount()
          throw error
        }
        return { update: render, dispose: () => root.unmount() }
      }
      mountByComponent.set(component, mount)
    }
    return { ...visual, mount }
  }

  return createEdgeOverlayLayer({
    ...shared,
    ...(overlay ? { overlay: adapt(overlay) } : {}),
    override: (...args) => {
      const replacement = override?.(...args)
      return replacement ? adapt(replacement) : replacement
    }
  })
}
