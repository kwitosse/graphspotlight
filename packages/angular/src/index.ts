import {
  afterNextRender,
  computed,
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
  updateGraphPresentation,
  type GraphEdgeAnchorResolver,
  type GraphEngine,
  type GraphPresentation,
  type GraphStyleRules,
  type GraphViewFilter
} from '@graphspotlight/engine'
import {
  attachGraphInput,
  attachGraphItemList,
  createSelectionState,
  selectionToInteractionRenderState,
  type GraphNodeDoubleClickEvent,
  type GraphItemListHandle,
  type GraphItemListOptions,
  type GraphHoverEffectOptions,
  type GraphInputPolicy,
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
  /** Styles nodes, edges and labels from their data. Changes apply in place. */
  readonly styleRules = input<GraphStyleRules>()
  /** Attaches edges at your own points, for example ports. */
  readonly edgeAnchors = input<GraphEdgeAnchorResolver | null>()
  /**
   * Hides nodes and edges without changing `graph`. The layout runs again when
   * a filter reveals nodes without a position.
   */
  readonly viewFilters = input<readonly GraphViewFilter[]>()
  /** What input does, for example `{ wheelAction: 'page' }`. */
  readonly interactive = input<GraphInputPolicy>({})
  /** Show a pointer over nodes and edges. Defaults to true. */
  readonly cursorFeedback = input(true)
  /** Highlight the neighbors of the hovered node and dim everything else. */
  readonly highlightNeighbors =
    input<GraphHoverEffectOptions['highlightNeighbors']>()
  /**
   * Show a tooltip over the hovered node or edge. `true` shows its label. A
   * function returns your own text or element, or null for no tooltip.
   */
  readonly tooltip = input<GraphHoverEffectOptions['tooltip']>()
  readonly ariaLabel = input('Graph')
  /**
   * Visually hidden list of the nodes and edges for keyboard and screen reader
   * users. Pass texts to translate it, or `false` when the app provides its
   * own keyboard access.
   */
  readonly itemList = input<boolean | GraphItemListOptions>(true)

  readonly ready = output<GraphEngine>()
  readonly graphEvent = output<GraphEvent>()
  readonly nodeDoubleClick = output<GraphNodeDoubleClickEvent>()
  readonly selectionChange = output<SelectionState>()
  readonly viewportChange = output<ViewportState>()
  readonly error = output<unknown>()

  private readonly surface =
    viewChild.required<ElementRef<HTMLDivElement>>('surface')
  private readonly engine = signal<GraphEngine | null>(null)
  private appliedGraph: RawGraph | undefined
  private applied: GraphPresentation = {}
  private readonly layoutRequest = signal(0)
  private handledLayoutRequest = 0
  private readonly hasItemList = computed(() => this.itemList() !== false)
  private readonly listHandle = signal<GraphItemListHandle | null>(null)
  // The initial layout placed the nodes, so it may place revealed ones too.
  private rearrange = false

  constructor() {
    const lifetime = inject(DestroyRef)
    afterNextRender(() => {
      const surface = this.surface().nativeElement
      const renderer = new CanvasGraphRenderer()
      const graph = this.graph()
      let engine: GraphEngine
      try {
        this.applied = this.presentation()
        engine = createGraphEngine({ graph, renderer, ...this.applied })
      } catch (error) {
        this.error.emit(error)
        return
      }
      this.appliedGraph = graph
      const { interactive, cursorFeedback, highlightNeighbors, tooltip } = this
      const detach = attachGraphInput(surface, engine, renderer, {
        policy: () => interactive(),
        get cursorFeedback() {
          return cursorFeedback()
        },
        get highlightNeighbors() {
          return highlightNeighbors()
        },
        get tooltip() {
          return tooltip()
        },
        onSelectionChange: (selection) => this.select(engine, selection),
        onNodeDoubleClick: (event) => this.nodeDoubleClick.emit(event),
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
      if (!engine || !this.hasItemList()) return
      const handle = untracked(() =>
        attachGraphItemList(
          this.surface().nativeElement,
          engine,
          {
            policy: () => this.interactive(),
            onSelectionChange: (selection) => this.select(engine, selection),
            onViewportChange: (viewport) => this.viewportChange.emit(viewport)
          },
          this.itemList()
        )
      )
      this.listHandle.set(handle)
      onCleanup(() => {
        this.listHandle.set(null)
        handle()
      })
    })

    // New texts must not replace the list, which can have the focus.
    // The help text also depends on what input is allowed.
    effect(() => {
      this.interactive()
      this.listHandle()?.update(this.itemList())
    })

    effect((onCleanup) => {
      const engine = this.engine()
      const graph = this.graph()
      const createLayout = this.createLayout()
      const request = this.layoutRequest()
      if (!engine) return
      untracked(() => {
        const onlyPresentationChanged = request !== this.handledLayoutRequest
        this.handledLayoutRequest = request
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
            if (this.applied.viewFilters !== this.viewFilters()) {
              // Never run the old filters on the new graph, or the reverse.
              engine.setViewFilters([])
              this.applied = { ...this.applied, viewFilters: undefined }
            }
            engine.loadGraph(graph)
            this.appliedGraph = graph
            this.rearrange = false
            this.updatePresentation(engine)
          }
          layout = createLayout?.()
          const job = layout
            ? engine.startLayout(layout, { fitToView: true })
            : createLayout === undefined
              ? startInitialLayout(engine, { rearrange: this.rearrange })
              : undefined
          if (job) {
            this.rearrange = createLayout === undefined
            cancel = job.cancel
            void job.finished.catch((error: unknown) => {
              if (active) this.error.emit(error)
            })
          } else if (!onlyPresentationChanged) {
            engine.fitToView()
          }
        } catch (error) {
          this.error.emit(error)
        }
      })
    })

    effect(() => {
      const engine = this.engine()
      this.presentation()
      if (!engine) return
      untracked(() => {
        if (this.updatePresentation(engine))
          this.layoutRequest.update((count) => count + 1)
      })
    })
  }

  private presentation(): GraphPresentation {
    return {
      styleRules: this.styleRules(),
      edgeAnchors: this.edgeAnchors(),
      viewFilters: this.viewFilters()
    }
  }

  private updatePresentation(engine: GraphEngine): boolean {
    const previous = this.applied
    this.applied = this.presentation()
    const { needsLayout, errors } = updateGraphPresentation(
      engine,
      previous,
      this.applied
    )
    for (const error of errors) this.error.emit(error)
    return needsLayout
  }

  private select(engine: GraphEngine, selection: SelectionState) {
    const next = createSelectionState(selection)
    engine.setInteractionState(
      selectionToInteractionRenderState(next, engine.getInteractionState())
    )
    this.selectionChange.emit(next)
  }
}
