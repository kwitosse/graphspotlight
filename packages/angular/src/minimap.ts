import type { ElementRef } from '@angular/core'
import {
  Component,
  computed,
  effect,
  input,
  signal,
  untracked,
  viewChild
} from '@angular/core'
import { installGraphExtension, type GraphEngine } from '@graphspotlight/engine'
import { missingLayersError } from '@graphspotlight/engine/internal'
import {
  createMinimapPlugin,
  type MinimapAppearance,
  type MinimapPlugin
} from '@graphspotlight/layer-minimap'

import { graphHosts, injectGraphEngine } from './host.js'
import { PANEL_STYLES, stackHost, type GraphPanelPosition } from './panel.js'

/**
 * A small overview with the visible area. People drag in it to move the
 * camera. Put it inside `graphspotlight-graph`.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-minimap',
  standalone: true,
  template: '<div #container></div>',
  styles: [PANEL_STYLES],
  host: { '[attr.data-position]': 'position()' }
})
export class GraphMinimapComponent {
  /** Corner of the graph. */
  readonly position = input<GraphPanelPosition>('bottom-right')
  /** Only needed outside the graph: the engine from its `ready` output. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- See GraphComponent.
  readonly engine = input<GraphEngine<any, any> | null>()
  readonly width = input<number>()
  readonly height = input<number>()
  /** Accessible name. Defaults to `Graph overview`. */
  readonly label = input<string>()
  /**
   * Colors and node drawing. By default, nodes keep their color and shape, and
   * everything else follows the theme of the graph.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- See GraphComponent.
  readonly appearance = input<MinimapAppearance<any, any>>({
    nodeMode: 'graph'
  })

  private readonly container =
    viewChild.required<ElementRef<HTMLElement>>('container')
  private readonly surrounding = injectGraphEngine()
  private readonly source = computed(() => this.engine() ?? this.surrounding())
  private readonly plugin = signal<MinimapPlugin | null>(null)

  constructor() {
    stackHost(this.position)
    effect((onCleanup) => {
      const engine = this.source()
      const container = this.container().nativeElement
      const size = {
        width: this.width(),
        height: this.height(),
        label: this.label()
      }
      const host = engine && graphHosts.get(engine)
      if (!engine || !host) return
      const { layers } = host
      if (layers === null) {
        host.onError(missingLayersError('GraphMinimapComponent'))
        return
      }
      const plugin = untracked(() =>
        createMinimapPlugin({
          renderer: layers,
          container,
          ...size,
          compact: true,
          appearance: this.appearance(),
          onViewportChange: (viewport) => host.onViewportChange(viewport)
        })
      )
      const handle = untracked(() => installGraphExtension(engine, plugin))
      this.plugin.set(plugin)
      onCleanup(() => {
        this.plugin.set(null)
        handle.dispose()
      })
    })
    effect(() => {
      this.plugin()?.setAppearance(this.appearance())
    })
  }
}
