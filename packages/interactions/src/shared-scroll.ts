import { scrollerInside } from './input-target.js'
import type { GraphInputPolicy } from './pointer-controller.js'

/** The browser gestures that the graph leaves to the page. */
export function graphTouchAction(
  policy: GraphInputPolicy
): 'none' | 'auto' | 'pan-x pan-y' {
  if (policy.touch === false) return 'auto'
  if (policy.sharedScroll) return 'pan-x pan-y'
  return policy.touchOwnership === 'page' ? 'auto' : 'none'
}

export interface GraphSharedScroll {
  /** Follow a changed policy. */
  sync(): void
  dispose(): void
}

// Kept after loading, so that later graphs start without a delay.
let details: typeof import('./shared-scroll-details.js') | undefined

/** Loads the code for `sharedScroll` and `wheelAction: 'auto'`. */
export async function loadSharedScroll(): Promise<void> {
  details ??= await import('./shared-scroll-details.js')
}

/** False until the code is there, which is long before a person scrolls. */
export const isTrackpadScroll = (
  surface: HTMLElement,
  event: WheelEvent
): boolean => details?.isTrackpadScroll(surface, event) ?? false

/** Few graphs share their scrolling, so its code loads when one does. */
export function attachSharedScroll(
  surface: HTMLElement,
  policy: () => GraphInputPolicy,
  isTarget: (target: EventTarget | null) => boolean
): GraphSharedScroll {
  let shared: GraphSharedScroll | undefined
  let loading = false
  let disposed = false
  const sync = (): void => {
    if (disposed) return
    if (shared) return shared.sync()
    const { sharedScroll, wheelAction } = policy()
    if (!sharedScroll && wheelAction !== 'auto') return
    if (details)
      shared = details.createSharedScroll(
        surface,
        policy,
        (target, wheel) =>
          isTarget(target) && !(wheel && scrollerInside(surface, wheel))
      )
    else if (!loading) {
      loading = true
      loadSharedScroll().then(sync, (error: unknown) => {
        // Tried again with the next change.
        loading = false
        globalThis.console?.warn(
          'GraphSpotlight could not load the code for shared scrolling.',
          error
        )
      })
    }
  }
  sync()
  return {
    sync,
    dispose() {
      disposed = true
      shared?.dispose()
    }
  }
}
