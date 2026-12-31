import {
  afterNextRender,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input
} from '@angular/core'
import { placePanel } from '@graphspotlight/engine/internal'

import { injectGraphEngine } from './host.js'

/** @experimental */
export type GraphPanelPosition =
  'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

/**
 * Places an element in a corner. A stylesheet instead of inline styles lets
 * the app move it with its own `style` or `class`. The compiler reads this text,
 * so it repeats the values of `PANEL_TOP` and `PANEL_BOTTOM` in the engine.
 */
export const PANEL_STYLES = `
  :host { position: absolute; z-index: 100; }
  :host([data-position^='top']) { top: calc(12px + var(--graphspotlight-shift, 0px)); }
  :host([data-position^='bottom']) { bottom: calc(12px + var(--graphspotlight-bottom, 0px) + var(--graphspotlight-shift, 0px)); }
  :host([data-position$='left']) { left: 12px; }
  :host([data-position$='right']) { right: 12px; }
`

/** For a control in a corner, or with `static` where the app puts it. */
export const CORNER_STYLES = `${PANEL_STYLES}
  :host { display: block; }
  :host([data-position='static']) { position: static; }
`

/** An open list covers the details. */
export const LIST_STYLES = `${CORNER_STYLES}
  :host([data-position]) { z-index: calc(102 + var(--graphspotlight-order, 0)); }
`

/** A long legend scrolls inside the graph. */
export const SCROLLING_STYLES = `${CORNER_STYLES}
  :host([data-position]) { display: flex; max-height: calc(100% - 24px - var(--graphspotlight-taken, 0px)); }
  :host([data-position='static']) { display: block; max-height: none; }
`

/** The middle of the upper or the lower edge. */
export const CENTERED_STYLES = `
  :host([data-position='top']), :host([data-position='bottom']) { right: 12px; left: 12px; width: fit-content; margin: 0 auto; }
`

/**
 * Puts the element of a component below others in its corner and keeps nodes out
 * from under it. Call it in the constructor, with its `position`.
 */
export function stackHost(position: () => string): void {
  const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement
  const engine = injectGraphEngine()
  let leave: (() => void) | undefined
  const enter = () => {
    leave?.()
    leave = placePanel(
      element,
      () => {
        // Not in a corner when the app has put it somewhere else.
        const place = element.dataset['position'] ?? ''
        if (place.startsWith('top')) return 'top'
        return place.startsWith('bottom') ? 'bottom' : null
      },
      engine()
    )
  }
  afterNextRender(() => {
    enter()
    destroyed.onDestroy(() => leave?.())
  })
  const destroyed = inject(DestroyRef)
  effect(() => {
    position()
    engine()
    // The attribute follows with the same change detection.
    if (leave) queueMicrotask(() => leave && enter())
  })
}

/**
 * Places your own content in a corner, inside the graph and above the drawing.
 * Panels in the same corner stand below each other.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-panel',
  standalone: true,
  template: '<ng-content />',
  styles: [PANEL_STYLES],
  host: { '[attr.data-position]': 'position()' }
})
export class GraphPanelComponent {
  /** Corner of the graph. */
  readonly position = input<GraphPanelPosition>('top-left')

  protected readonly place = stackHost(this.position)
}
