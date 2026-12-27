import type * as React from 'react'
import type {
  HtmlNodeLayerOptions,
  HtmlNodeCardContext,
  HtmlGraphLayer
} from '@graphspotlight/renderer'
import { createHtmlNodeLayer } from '@graphspotlight/renderer/internal'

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
  /** Pure key for all context values used by the card. Equal keys skip React updates within the same content epoch. */
  readonly getCardRenderKey?: (context: HtmlNodeCardContext<N, E>) => unknown
}

/** Thin React root adapter; all geometry, input and visibility stay in renderer. */
export function createReactHtmlNodeLayer<N = unknown, E = unknown>(
  options: ReactHtmlNodeLayerOptions<N, E>
): HtmlGraphLayer<N, E> {
  const { createRoot, renderCard, getCardRenderKey, ...shared } = options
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
      let signal = context.signal
      let skippedUpdate = false
      let renderKey = getCardRenderKey?.(context)
      root.render(renderCard(context))
      return {
        update(next) {
          if (disposed) return
          const key = getCardRenderKey?.(next)
          skippedUpdate =
            getCardRenderKey !== undefined &&
            signal === next.signal &&
            Object.is(renderKey, key)
          if (skippedUpdate) return
          root.render(renderCard(next))
          signal = next.signal
          renderKey = key
        },
        shouldMeasureAfterUpdate: () => !skippedUpdate,
        dispose: cleanup
      }
    }
  })
}
