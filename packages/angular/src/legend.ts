import { Component, input } from '@angular/core'
import {
  attachGraphLegend,
  type GraphLegendOptions,
  type GraphLegendTexts
} from '@graphspotlight/engine'
import { CornerControl, NO_METHODS, connectElement } from './control.js'
import { SCROLLING_STYLES, type GraphPanelPosition } from './panel.js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Lets `nodeValue` name the type of your data.
type LegendOptions = GraphLegendOptions<any, any>

/**
 * Explains colors, sizes and lines. Put it inside `graphspotlight-graph` and
 * give it your style scales or your own entries. Pointing at an entry
 * highlights its nodes or edges, and a click hides them. Works with every
 * renderer.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-legend',
  standalone: true,
  // Hidden until the graph is there.
  template: '<div #element style="display: none"></div>',
  styles: [SCROLLING_STYLES]
})
export class GraphLegendComponent extends CornerControl {
  /** Corner of the graph. */
  readonly position = input<GraphPanelPosition>('top-right')
  readonly sections = input.required<LegendOptions['sections']>()
  /** Name that screen readers announce. Defaults to `Legend`. */
  readonly label = input<string>()
  /** Translate the names of the handles at a range of colors. */
  readonly labels = input<GraphLegendTexts>()

  constructor() {
    super()
    connectElement(this, attachGraphLegend, NO_METHODS)
  }
}
