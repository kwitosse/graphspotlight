import { Component, input } from '@angular/core'
import {
  attachGraphControls,
  type GraphControlTexts,
  type GraphEngineFitOptions
} from '@graphspotlight/engine'
import { ElementControl, NO_METHODS, connectElement } from './control.js'
import { PANEL_STYLES, stackHost, type GraphPanelPosition } from './panel.js'

/**
 * Buttons that zoom in, zoom out and bring the whole graph into view. Put it
 * inside `graphspotlight-graph`. Its content appears below the buttons.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-controls',
  standalone: true,
  // Hidden until the graph is there.
  template: '<div #element style="display: none"><ng-content /></div>',
  styles: [PANEL_STYLES],
  host: { '[attr.data-position]': 'position()' }
})
export class GraphControlsComponent extends ElementControl {
  /** Corner of the graph. */
  readonly position = input<GraphPanelPosition>('bottom-left')
  readonly orientation = input<'vertical' | 'horizontal'>('vertical')
  readonly showZoom = input(true)
  readonly showFitToView = input(true)
  /**
   * Adds a button that moves the selected nodes without dragging: press it,
   * then click their new place.
   */
  readonly showMove = input(false)
  /**
   * Adds a button that shows the graph in full screen. It is missing where the
   * browser cannot do that, as on iPhones.
   */
  readonly showFullScreen = input(false)
  /** Defaults to the rendered graph with some padding. */
  readonly fitOptions = input<GraphEngineFitOptions>()
  /** Translate the names that screen readers announce. */
  readonly labels = input<GraphControlTexts>()

  constructor() {
    super()
    stackHost(this.position)
    connectElement(this, attachGraphControls, NO_METHODS)
  }
}
