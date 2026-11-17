import type * as React from 'react'
import {
  createHtmlNodeLayer,
  type HtmlNodeLayerOptions,
  type HtmlNodeCardContext,
  type HtmlGraphLayer
} from '@graphora/renderer'

/** Compatible with react-dom/client Root, injected to keep DOM bindings optional. */
export interface GraphHtmlReactRoot {
  render(children: React.ReactNode): void
  unmount(): void
}
export interface ReactHtmlNodeLayerOptions<
  N = unknown,
  E = unknown
> extends Omit<HtmlNodeLayerOptions<N, E>, 'mountCard'> {
  readonly createRoot: (element: HTMLElement) => GraphHtmlReactRoot
  readonly renderCard: (context: HtmlNodeCardContext<N, E>) => React.ReactNode
}

/** Thin React root adapter; all geometry, input and visibility stay in renderer. */
export function createReactHtmlNodeLayer<N = unknown, E = unknown>(
  options: ReactHtmlNodeLayerOptions<N, E>
): HtmlGraphLayer<N, E> {
  const { createRoot, renderCard, ...shared } = options
  return createHtmlNodeLayer({
    ...shared,
    mountCard(element, context) {
      const root = createRoot(element)
      let disposed = false
      const cleanup = () => {
        if (!disposed) {
          disposed = true
          root.unmount()
        }
      }
      context.onCleanup(cleanup)
      root.render(renderCard(context))
      return {
        update(next) {
          if (!disposed) root.render(renderCard(next))
        },
        dispose: cleanup
      }
    }
  })
}
