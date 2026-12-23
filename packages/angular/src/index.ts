import {
  afterNextRender,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild
} from '@angular/core'
import type { GraphEvent, RawGraph } from '@graphspotlight/core'
import {
  createGraphEngine,
  startInitialLayout,
  type GraphEngine
} from '@graphspotlight/engine'
import {
  attachGraphInput,
  createSelectionState,
  selectionToInteractionRenderState,
  type SelectionState
} from '@graphspotlight/interactions'
import type { GraphLayout } from '@graphspotlight/layouts'
import {
  CanvasGraphRenderer,
  type ViewportState
} from '@graphspotlight/renderer'

/** Angular standalone component for an application-owned graph. */
@Component({
  selector: 'graphspotlight-graph',
  standalone: true,
  template: `<div
    #surface
    role="region"
    [attr.aria-label]="ariaLabel()"
    style="width: 100%; height: 100%; min-width: 0; min-height: 0;"
  ></div>`,
  styles: [':host { display: block; width: 100%; height: 100%; }']
})
export class GraphComponent {
  readonly graph = input.required<RawGraph>()
  /**
   * Creates a layout owned by this mounted component. When omitted and no node
   * has a position, a force layout arranges the graph. Pass `null` to leave
   * placement to the application.
   */
  readonly createLayout = input<
    (() => GraphLayout & { dispose?(): void }) | null
  >()
  readonly ariaLabel = input('Graph')

  readonly ready = output<GraphEngine>()
  readonly graphEvent = output<GraphEvent>()
  readonly selectionChange = output<SelectionState>()
  readonly viewportChange = output<ViewportState>()
  readonly error = output<unknown>()

  private readonly surface =
    viewChild.required<ElementRef<HTMLDivElement>>('surface')
  private readonly engine = signal<GraphEngine | null>(null)
  private appliedGraph: RawGraph | undefined

  constructor() {
    const lifetime = inject(DestroyRef)
    afterNextRender(() => {
      const surface = this.surface().nativeElement
      const renderer = new CanvasGraphRenderer()
      const graph = this.graph()
      let engine: GraphEngine
      try {
        engine = createGraphEngine({ graph, renderer })
      } catch (error) {
        this.error.emit(error)
        return
      }
      this.appliedGraph = graph
      const detach = attachGraphInput(surface, engine, renderer, {
        onSelectionChange: (selection) => {
          const next = createSelectionState(selection)
          engine.setInteractionState(
            selectionToInteractionRenderState(
              next,
              engine.getInteractionState()
            )
          )
          this.selectionChange.emit(next)
        },
        onViewportChange: (viewport) => this.viewportChange.emit(viewport)
      })
      const unsubscribe = engine.onAny((event) => this.graphEvent.emit(event))
      const dispose = () => {
        this.engine.set(null)
        try {
          unsubscribe()
          detach()
        } finally {
          engine.destroy()
        }
      }
      try {
        engine.mount(surface)
        lifetime.onDestroy(dispose)
        this.engine.set(engine)
        this.ready.emit(engine)
      } catch (error) {
        dispose()
        this.error.emit(error)
      }
    })

    effect((onCleanup) => {
      const engine = this.engine()
      const graph = this.graph()
      const createLayout = this.createLayout()
      if (!engine) return
      untracked(() => {
        let active = true
        let layout: ReturnType<NonNullable<typeof createLayout>> | undefined
        let cancel: (() => void) | undefined
        onCleanup(() => {
          active = false
          try {
            cancel?.()
          } finally {
            layout?.dispose?.()
          }
        })
        try {
          if (this.appliedGraph !== graph) {
            engine.loadGraph(graph)
            this.appliedGraph = graph
          }
          layout = createLayout?.()
          const job = layout
            ? engine.startLayout(layout, { fitToView: true })
            : createLayout === undefined
              ? startInitialLayout(engine)
              : undefined
          if (job) {
            cancel = job.cancel
            void job.finished.catch((error: unknown) => {
              if (active) this.error.emit(error)
            })
          } else {
            engine.fitToView()
          }
        } catch (error) {
          this.error.emit(error)
        }
      })
    })
  }
}
