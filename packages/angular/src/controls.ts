import {
  Component,
  computed,
  effect,
  ElementRef,
  input,
  signal,
  untracked,
  viewChild
} from '@angular/core'
import {
  attachGraphControls,
  type GraphControlsHandle,
  type GraphControlsOptions,
  type GraphControlTexts,
  type GraphEngine,
  type GraphEngineFitOptions
} from '@graphspotlight/engine'

import { graphHosts, injectGraphEngine } from './host.js'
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
  template: '<div #group style="display: none"><ng-content /></div>',
  styles: [PANEL_STYLES],
  host: { '[attr.data-position]': 'position()' }
})
export class GraphControlsComponent {
  /** Corner of the graph. */
  readonly position = input<GraphPanelPosition>('bottom-left')
  /** Only needed outside the graph: the engine from its `ready` output. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- See GraphComponent.
  readonly engine = input<GraphEngine<any, any> | null>()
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

  private readonly group = viewChild.required<ElementRef<HTMLElement>>('group')
  private readonly surrounding = injectGraphEngine()
  private readonly source = computed(() => this.engine() ?? this.surrounding())
  private readonly handle = signal<GraphControlsHandle | null>(null)

  constructor() {
    stackHost(this.position)
    effect((onCleanup) => {
      const engine = this.source()
      const element = this.group().nativeElement
      if (!engine) return
      const handle = untracked(() =>
        attachGraphControls(element, engine, this.options(engine))
      )
      this.handle.set(handle)
      onCleanup(() => {
        this.handle.set(null)
        handle()
      })
    })
    effect(() => {
      const engine = this.source()
      if (engine) this.handle()?.update(this.options(engine))
    })
  }

  private options(engine: GraphEngine): GraphControlsOptions {
    return {
      orientation: this.orientation(),
      showZoom: this.showZoom(),
      showFitToView: this.showFitToView(),
      showMove: this.showMove(),
      showFullScreen: this.showFullScreen(),
      fitOptions: this.fitOptions(),
      labels: this.labels(),
      onViewportChange: (viewport) =>
        graphHosts.get(engine)?.onViewportChange(viewport)
    }
  }
}
