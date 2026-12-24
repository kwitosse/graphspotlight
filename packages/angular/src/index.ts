/**
 * Angular graph component and its building blocks.
 *
 * @packageDocumentation
 * @experimental
 */
import {
  afterNextRender,
  computed,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  NgZone,
  output,
  signal,
  untracked,
  viewChild,
  type OutputEmitterRef
} from '@angular/core'
import type { GraphEvent, GraphId, RawGraph } from '@graphspotlight/core'
import {
  createGraphEngine,
  createGraphStructure,
  frameInitialGraph,
  getGraphLayers,
  startInitialLayout,
  updateGraphPresentation,
  type GraphCollapseChange,
  type GraphEdgeAnchorResolver,
  type GraphEngine,
  type GraphEngineFitOptions,
  type GraphGroupBackgroundOptions,
  type GraphPresentation,
  type GraphStyleRules,
  type GraphTreeTraversal,
  type GraphViewFilter,
  type GraphViewGroup
} from '@graphspotlight/engine'
import {
  attachGraphInput,
  attachGraphItemList,
  createSelectionState,
  selectionToInteractionRenderState,
  type GraphNodeDoubleClickEvent,
  type GraphDomInputHandle,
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

import { GRAPH_ENGINE, graphHosts } from './host.js'

export { GraphControlsComponent } from './controls.js'
export { injectGraphEngine } from './host.js'
export { GraphMinimapComponent } from './minimap.js'
export { GraphPanelComponent, type GraphPanelPosition } from './panel.js'

/**
 * The graph runs outside the Angular zone, so that pointer moves do not check
 * the whole app. Its listeners have to run inside, or a template with plain
 * fields does not show what they changed.
 */
function listenInZone<T>(target: OutputEmitterRef<T>, zone: NgZone): void {
  const { subscribe } = target
  target.subscribe = (listener) =>
    subscribe.call(target, (value: T) => zone.run(() => listener(value)))
}

/**
 * Angular standalone component for an application-owned graph.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-graph',
  standalone: true,
  template: `<div
    #surface
    role="region"
    [attr.aria-label]="ariaLabel()"
    style="position: relative; width: 100%; height: 100%; min-width: 0; min-height: 0;"
  >
    <ng-content />
  </div>`,
  styles: [':host { display: block; width: 100%; height: 100%; }'],
  providers: [
    {
      provide: GRAPH_ENGINE,
      useFactory: () => inject(GraphComponent).mountedEngine
    }
  ]
})
export class GraphComponent {
  // The component is not generic. `any` lets an app pass values that are typed
  // with its own records, such as `GraphStyleRules<Service>`.
  /* eslint-disable @typescript-eslint/no-explicit-any */
  readonly graph = input.required<RawGraph<any, any>>()
  /**
   * Creates a layout owned by this mounted component. When omitted and no node
   * has a position, a force layout arranges the graph. Pass `null` to leave
   * placement to the application.
   */
  readonly createLayout = input<
    (() => GraphLayout<any, any> & { dispose?(): void }) | null
  >()
  /**
   * Brings the graph into view after a layout, and when a graph with its own
   * positions is loaded. Pass `extent: 'rendered'` to make room for the labels
   * and the full size of the nodes, or `false` to leave the camera alone.
   */
  readonly fitToViewOnLayout = input<boolean | GraphEngineFitOptions>()
  /** Styles nodes, edges and labels from their data. Changes apply in place. */
  readonly styleRules = input<GraphStyleRules<any, any>>()
  /** Attaches edges at your own points, for example ports. */
  readonly edgeAnchors = input<GraphEdgeAnchorResolver<any, any> | null>()
  /**
   * Hides nodes and edges without changing `graph`. The layout runs again when
   * a filter reveals nodes without a position.
   */
  readonly viewFilters = input<readonly GraphViewFilter<any, any>[]>()
  /**
   * Named sets of nodes, drawn as boxes. Set `parentId` to put a group inside
   * another one. A node can belong directly to one group only.
   */
  readonly groups = input<readonly GraphViewGroup[]>()
  /**
   * Closed groups. Each is drawn as one node, and its connections to the
   * outside are merged. Use `[(collapsedGroupIds)]` to keep them in your state.
   */
  readonly collapsedGroupIds = input<readonly string[]>()
  /** Groups that are closed at first when the graph keeps track itself. */
  readonly defaultCollapsedGroupIds = input<readonly string[]>()
  /** The boxes behind open groups. `false` draws none. */
  readonly groupBackground = input<boolean | GraphGroupBackgroundOptions>(true)
  /**
   * Lets people close the branches of a tree. Every node with children gets a
   * button. `true` means that edges point from parent to child. Use `incoming`
   * when they point from child to parent. The layout from `createLayout` runs
   * again after each change, and the node that was pressed stays in place.
   */
  readonly collapsible = input<boolean | GraphTreeTraversal>(false)
  /**
   * Nodes whose branches are closed. Use `[(collapsedNodeIds)]` to keep them in
   * your state.
   */
  readonly collapsedNodeIds = input<readonly GraphId[]>()
  /** Nodes that are closed at first when the graph keeps track itself. */
  readonly defaultCollapsedNodeIds = input<readonly GraphId[]>()
  /**
   * The buttons that open and close groups and branches. Pass `false` when the
   * app has its own.
   */
  readonly collapseControls = input(true)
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
  readonly tooltip = input<GraphHoverEffectOptions<any, any>['tooltip']>()
  readonly ariaLabel = input('Graph')
  /**
   * Visually hidden list of the nodes and edges for keyboard and screen reader
   * users. Pass texts to translate it, or `false` when the app provides its
   * own keyboard access.
   */
  readonly itemList = input<boolean | GraphItemListOptions<any, any>>(true)

  readonly ready = output<GraphEngine<any, any>>()
  readonly graphEvent = output<GraphEvent<any, any>>()
  readonly nodeDoubleClick = output<GraphNodeDoubleClickEvent<any>>()
  readonly selectionChange = output<SelectionState>()
  readonly collapsedGroupIdsChange = output<readonly string[]>()
  readonly collapsedNodeIdsChange = output<readonly GraphId[]>()
  readonly viewportChange = output<ViewportState>()
  readonly error = output<unknown>()

  /* eslint-enable @typescript-eslint/no-explicit-any */

  private readonly surface =
    viewChild.required<ElementRef<HTMLDivElement>>('surface')
  private readonly engine = signal<GraphEngine | null>(null)
  private readonly input = signal<GraphDomInputHandle | null>(null)
  /** @internal For `injectGraphEngine`. */
  readonly mountedEngine = this.engine.asReadonly()
  /** An output does not tell whether anyone listens. */
  private errorListeners = 0
  private appliedGraph: RawGraph | undefined
  private applied: GraphPresentation = {}
  private readonly layoutRequest = signal(0)
  private handledLayoutRequest = 0
  private readonly hasItemList = computed(() => this.itemList() !== false)
  private readonly listHandle = signal<GraphItemListHandle | null>(null)
  // The initial layout placed the nodes, so it may place revealed ones too.
  private rearrange = false
  // Changes when someone opens or closes a group or branch of its own.
  private readonly ownCollapse = signal(0)
  /** The next layout keeps the node in place whose branch was pressed. */
  private collapse: GraphCollapseChange | undefined
  private readonly structure = createGraphStructure({
    onChange: () => this.ownCollapse.update((count) => count + 1),
    onCollapsedGroupsChange: (ids) => this.collapsedGroupIdsChange.emit(ids),
    onCollapsedNodesChange: (ids) => this.collapsedNodeIdsChange.emit(ids),
    onError: (error) => this.report(error)
  })

  constructor() {
    const zone = inject(NgZone)
    listenInZone(this.ready, zone)
    listenInZone(this.graphEvent, zone)
    listenInZone(this.nodeDoubleClick, zone)
    listenInZone(this.selectionChange, zone)
    listenInZone(this.collapsedGroupIdsChange, zone)
    listenInZone(this.collapsedNodeIdsChange, zone)
    listenInZone(this.viewportChange, zone)
    listenInZone(this.error, zone)
    const { error } = this
    const { subscribe } = error
    error.subscribe = (listener) => {
      this.errorListeners++
      const subscription = subscribe.call(error, listener)
      return {
        unsubscribe: () => {
          this.errorListeners--
          subscription.unsubscribe()
        }
      }
    }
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
        this.report(error)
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
      let unmountStructure: (() => void) | undefined
      const dispose = () => {
        this.input.set(null)
        this.engine.set(null)
        try {
          unmountStructure?.()
          unsubscribe()
          detach()
        } finally {
          engine.destroy()
        }
      }
      try {
        engine.mount(surface)
        const layers = getGraphLayers(renderer)
        graphHosts.set(engine, {
          layers,
          onViewportChange: (viewport) => this.viewportChange.emit(viewport),
          onError: (error) => this.report(error)
        })
        unmountStructure = this.structure.mount(engine, layers)
        lifetime.onDestroy(dispose)
        this.input.set(detach)
        this.engine.set(engine)
        this.ready.emit(engine)
      } catch (error) {
        dispose()
        this.report(error)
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

    // The browser reads the touch style before a touch begins.
    effect(() => this.input()?.syncTouchAction())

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
            if (this.applied.viewFilters !== this.presentation().viewFilters) {
              // Never run the old filters on the new graph, or the reverse.
              engine.setViewFilters([])
              this.applied = { ...this.applied, viewFilters: undefined }
            }
            // The dragged node can be gone or somewhere else.
            this.input()?.controller.pointerCancel(undefined, 'graph-updated')
            engine.loadGraph(graph)
            this.appliedGraph = graph
            this.rearrange = false
            this.updatePresentation(engine)
            this.structure.takeCollapseChange()
            this.collapse = undefined
          }
          const change = this.collapse
          const fit = this.fitToViewOnLayout()
          this.collapse = undefined
          layout = createLayout?.()
          const job = layout
            ? engine.startLayout(layout, {
                fitToView: change?.hasAnchor ? false : (fit ?? true)
              })
            : createLayout === undefined
              ? startInitialLayout(engine, {
                  rearrange: this.rearrange,
                  ...(fit !== undefined && { fitToView: fit })
                })
              : undefined
          if (job) {
            this.rearrange = createLayout === undefined
            cancel = job.cancel
            void job.finished
              .then(() => {
                const viewport = active && change?.restoreAnchor()
                if (viewport) this.viewportChange.emit(viewport)
              })
              .catch((error: unknown) => {
                if (active) this.report(error)
              })
          } else if (
            !onlyPresentationChanged &&
            engine.snapshot().nodes.some(({ position }) => position)
          ) {
            // Waits while the graph has no size, for example in a hidden tab.
            frameInitialGraph(engine, { fitToView: fit ?? true })
          }
        } catch (error) {
          this.report(error)
        }
      })
    })

    effect(() => {
      const engine = this.engine()
      this.presentation()
      if (!engine) return
      untracked(() => {
        const needsLayout = this.updatePresentation(engine)
        const change = this.structure.takeCollapseChange()
        // A tree that got smaller or larger is arranged again by its own layout.
        if (change && this.createLayout()) this.collapse = change
        if (needsLayout || this.collapse)
          this.layoutRequest.update((count) => count + 1)
      })
    })
  }

  private report(error: unknown): void {
    if (this.errorListeners > 0) this.error.emit(error)
    else console.error(error)
  }

  private presentation(): GraphPresentation {
    this.ownCollapse()
    return {
      styleRules: this.styleRules(),
      edgeAnchors: this.edgeAnchors(),
      ...this.structure.update({
        viewFilters: this.viewFilters(),
        groups: this.groups(),
        collapsedGroupIds: this.collapsedGroupIds(),
        defaultCollapsedGroupIds: this.defaultCollapsedGroupIds(),
        groupBackground: this.groupBackground(),
        collapsible: this.collapsible(),
        collapsedNodeIds: this.collapsedNodeIds(),
        defaultCollapsedNodeIds: this.defaultCollapsedNodeIds(),
        collapseControls: this.collapseControls()
      })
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
    for (const error of errors) this.report(error)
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
