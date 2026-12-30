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
  attachGraphLegend,
  type GraphEngine,
  type GraphLegendHandle,
  type GraphLegendOptions,
  type GraphLegendTexts
} from '@graphspotlight/engine'

import { graphHosts, injectGraphEngine } from './host.js'
import { stackHost, type GraphPanelPosition } from './panel.js'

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
  template: '<div #legend style="display: none"></div>',
  // A long legend scrolls inside the graph.
  styles: [
    ':host { display: block; }',
    ':host([data-position]) { display: flex; position: absolute; z-index: 100; max-height: calc(100% - 24px - var(--graphspotlight-taken, 0px)); }',
    ":host([data-position^='top']) { top: calc(12px + var(--graphspotlight-shift, 0px)); }",
    ":host([data-position^='bottom']) { bottom: calc(12px + var(--graphspotlight-bottom, 0px) + var(--graphspotlight-shift, 0px)); }",
    ":host([data-position$='left']) { left: 12px; }",
    ":host([data-position$='right']) { right: 12px; }"
  ],
  host: {
    '[attr.data-position]': 'engine() === undefined ? position() : null'
  }
})
export class GraphLegendComponent {
  /** Corner of the graph. */
  readonly position = input<GraphPanelPosition>('top-right')
  /**
   * Only needed outside the graph: the engine from its `ready` output. The
   * legend then stays where you put it.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- See GraphComponent.
  readonly engine = input<GraphEngine<any, any> | null>()
  readonly sections = input.required<LegendOptions['sections']>()
  /** Name that screen readers announce. Defaults to `Legend`. */
  readonly label = input<string>()
  /** Translate the names of the handles at a range of colors. */
  readonly labels = input<GraphLegendTexts>()

  private readonly element =
    viewChild.required<ElementRef<HTMLElement>>('legend')
  private readonly surrounding = injectGraphEngine()
  private readonly source = computed(() => this.engine() ?? this.surrounding())
  private readonly handle = signal<GraphLegendHandle | null>(null)

  constructor() {
    stackHost(this.position)
    // The legend calls functions of the app. What they read is not a
    // dependency of these effects.
    effect((onCleanup) => {
      const engine = this.source()
      const element = this.element().nativeElement
      if (!engine) return
      untracked(() => {
        const handle = attachGraphLegend(element, engine, this.options(engine))
        this.handle.set(handle)
        onCleanup(() => {
          this.handle.set(null)
          handle()
        })
      })
    })
    effect(() => {
      const engine = this.source()
      if (!engine) return
      const options = this.options(engine)
      const handle = this.handle()
      untracked(() => handle?.update(options))
    })
  }

  private options(engine: GraphEngine): LegendOptions {
    return {
      sections: this.sections(),
      label: this.label(),
      labels: this.labels(),
      onError: (error) => graphHosts.get(engine)?.onError(error)
    }
  }
}
