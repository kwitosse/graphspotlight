import { Component, input } from '@angular/core'

/** @experimental */
export type GraphPanelPosition =
  'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

/**
 * Places an element in a corner. A stylesheet instead of inline styles lets
 * the app move it with its own `style` or `class`.
 */
export const PANEL_STYLES = `
  :host { position: absolute; z-index: 100; }
  :host([data-position^='top']) { top: 12px; }
  :host([data-position^='bottom']) { bottom: calc(12px + var(--graphspotlight-bottom, 0px)); }
  :host([data-position$='left']) { left: 12px; }
  :host([data-position$='right']) { right: 12px; }
`

/**
 * Places your own content in a corner, inside the graph and above the drawing.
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
}
