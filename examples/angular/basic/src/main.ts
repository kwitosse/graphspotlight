import '@angular/compiler'
import {
  Component,
  afterNextRender,
  type ComponentRef,
  provideZonelessChangeDetection,
  reflectComponentType,
  signal,
  ViewChild,
  ViewContainerRef
} from '@angular/core'
import { bootstrapApplication } from '@angular/platform-browser'
import {
  connectNodes,
  createConnectionsQuestion,
  createTriangleSearch,
  findPatternInSlices
} from '@graphspotlight/analytics'
import type { GraphEngine } from '@graphspotlight/engine'
import type { RawGraph } from '@graphspotlight/core'
import {
  createGraphAnnotations,
  GraphAnalysisComponent,
  GraphNotesComponent,
  GraphResultListComponent,
  GraphLayoutPickerComponent,
  GraphSavedViewsComponent,
  GraphComponent,
  GraphContextMenuComponent,
  type GraphContextMenuContext,
  GraphControlsComponent,
  GraphLegendComponent,
  GraphDescriptionComponent,
  GraphDetailsComponent,
  GraphEventTimelineComponent,
  GraphFilterComponent,
  GraphGroupPickerComponent,
  GraphHiddenNoteComponent,
  GraphHistoryComponent,
  GraphLoadingComponent,
  GraphMergedEdgesComponent,
  GraphMinimapComponent,
  GraphGridComponent,
  GraphNeighborhoodComponent,
  GraphNodeDirective,
  GraphPanelComponent,
  GraphExpandComponent,
  GraphChangesComponent,
  GraphPathFinderComponent,
  GraphEdgeContentComponent,
  GraphEdgeDirective,
  GraphEdgeLineComponent,
  GraphEdgeLineDirective,
  GraphPatternFinderComponent,
  GraphPopoverComponent,
  GraphRowDirective,
  GraphSearchComponent,
  GraphStylePickerComponent,
  GraphTableComponent,
  GraphTimelineComponent,
  GraphToolbarComponent,
  bridgeHiddenNodes,
  type GraphCenterOptions
} from '@graphspotlight/angular'
import { createBrowserWorkerForceLayout } from '@graphspotlight/layouts/browser'
import type { SelectionState } from '@graphspotlight/interactions'

declare global {
  interface Window {
    graphspotlightExample?: GraphEngine
  }
}

const initial: RawGraph = {
  nodes: [
    { id: 'api', label: 'API' },
    { id: 'web', label: 'Web shop' },
    { id: 'worker', label: 'Worker' },
    { id: 'orders', label: 'Orders' },
    { id: 'mail', label: 'Mail' }
  ],
  edges: [
    { id: 'visits', source: 'web', target: 'api' },
    { id: 'calls', source: 'api', target: 'worker' },
    { id: 'reads', source: 'api', target: 'orders' },
    { id: 'sends', source: 'worker', target: 'mail' }
  ]
}

const styleRules: ReturnType<GraphComponent['styleRules']> = {
  nodes: [
    {
      id: 'queue',
      when: ({ id }) => id === 'queue',
      appearance: { node: { fill: '#b45309' } }
    }
  ]
}
// Edges stop a little before the node they point to.
const edgeAnchors: ReturnType<GraphComponent['edgeAnchors']> = ({
  source,
  target
}) => {
  const x = source.position.x - target.position.x
  const y = source.position.y - target.position.y
  const gap = (target.size.height / 2 + 4) / (Math.hypot(x, y) || 1)
  return {
    target: {
      x: target.position.x + x * gap,
      y: target.position.y + y * gap
    }
  }
}
const hideQueue: ReturnType<GraphComponent['viewFilters']> = [
  { id: 'queue', kind: 'node-filter', predicate: ({ id }) => id !== 'queue' }
]

@Component({
  selector: 'example-app',
  standalone: true,
  template: `
    <h1>Angular graph</h1>
    <button data-embed-hide (click)="toggle()">
      {{ mounted() ? 'Unmount graph' : 'Mount graph' }}
    </button>
    <button (click)="expand()">Add queue</button>
    <span class="selection">Selected: {{ selected() }}</span>
    <button data-embed-hide (click)="toggleQueue()">Hide or show queue</button>
    <button data-embed-hide (click)="inspect()">Inspect bound inputs</button>
    <button data-embed-hide (click)="inspectOwnership()">
      Inspect Angular ownership
    </button>
    <button data-embed-hide (click)="tryInvalidGraph()">
      Reject an invalid graph
    </button>
    <button data-embed-hide (click)="toggleParts()">
      Show or hide building blocks
    </button>
    <button data-embed-hide (click)="showApi()">Go to API</button>
    <button data-embed-hide (click)="showAll()">Show all</button>
    <button data-embed-hide (click)="measureImage()">Measure image</button>
    @if (error()) {
      <p role="alert">{{ error() }}</p>
    }
    <div class="graph">
      <ng-container #surface></ng-container>
    </div>
    <!-- Building blocks outside the graph position themselves in here. -->
    <div
      [style]="{ position: 'relative', height: partSummary() ? '10rem' : 0 }"
    >
      <ng-container #outside></ng-container>
    </div>
    <ng-container #below></ng-container>
    <!-- These texts change in use. Above the graph they would move it. -->
    <output data-embed-hide aria-label="Building blocks">{{
      partSummary()
    }}</output>
    <output data-embed-hide aria-label="Closed group">{{
      closedGroups()
    }}</output>
    <output data-embed-hide aria-label="Closed branch">{{
      closedNodes()
    }}</output>
    <output data-embed-hide aria-label="Binding readiness">{{
      initialized() ? 'Ready' : 'Waiting for mount'
    }}</output>
    <output data-embed-hide aria-label="Bound inputs">{{
      inputSummary()
    }}</output>
    <output data-embed-hide aria-label="Angular ownership">{{
      ownership()
    }}</output>
    <output data-embed-hide aria-label="Opened node">{{ opened() }}</output>
    <output data-embed-hide aria-label="Last input"
      >{{ lastInput() }}{{ hovering() ? ', pointer on graph' : '' }}</output
    >
    <output data-embed-hide aria-label="Graph event">{{
      graphEventType()
    }}</output>
    <output data-embed-hide aria-label="Viewport zoom">{{ zoom() }}</output>
    <output data-embed-hide aria-label="Disposed layout count">{{
      disposedLayouts()
    }}</output>
    <output data-embed-hide aria-label="Image size">{{ imageSize() }}</output>
    <output data-embed-hide aria-label="Selection">{{ selected() }}</output>
    @if (partSummary()) {
      <button data-embed-hide (click)="stepBack()">Two years back</button>
      <button data-embed-hide (click)="togglePlaying()">Play or pause</button>
      <button data-embed-hide (click)="find()">Find a node</button>
      <button data-embed-hide (click)="toggleMail()">Mail on or off</button>
      <output data-embed-hide aria-label="Explored">{{ explored() }}</output>
      <output data-embed-hide aria-label="Explore parts">{{
        exploreSummary()
      }}</output>
      <output data-embed-hide aria-label="Timeline state">{{
        timelineState()
      }}</output>
    }
  `
})
class Example {
  @ViewChild('surface', { read: ViewContainerRef, static: true })
  private surface?: ViewContainerRef
  @ViewChild('outside', { read: ViewContainerRef, static: true })
  private outside?: ViewContainerRef
  @ViewChild('below', { read: ViewContainerRef, static: true })
  private below?: ViewContainerRef
  private component: ComponentRef<GraphComponent> | undefined
  private graph = initial
  readonly mounted = signal(true)
  readonly selected = signal('None')
  readonly opened = signal('None')
  readonly error = signal('')
  readonly lastInput = signal('None')
  readonly hovering = signal(false)
  readonly initialized = signal(false)
  readonly graphEventType = signal('None')
  readonly zoom = signal('1.00')
  readonly inputSummary = signal('')
  readonly ownership = signal('')
  readonly partSummary = signal('')
  readonly imageSize = signal('None')
  readonly timelineState = signal('')
  private timeline?: GraphTimelineComponent
  readonly explored = signal('')
  readonly exploreSummary = signal('')
  private search?: GraphSearchComponent
  private filter?: GraphFilterComponent
  readonly closedGroups = signal('None')
  readonly closedNodes = signal('None')
  readonly disposedLayouts = signal(0)
  readonly createLayout: NonNullable<
    ReturnType<GraphComponent['createLayout']>
  > = () => {
    const layout = createBrowserWorkerForceLayout({
      iterations: 200,
      spacing: 'labels'
    })
    return {
      name: layout.name,
      capabilities: layout.capabilities,
      run: (graph, context) => layout.run(graph, context),
      dispose: () => {
        layout.dispose()
        this.disposedLayouts.update((count) => count + 1)
      }
    }
  }

  constructor() {
    afterNextRender(() => this.mount())
  }

  private mount(): void {
    if (!this.surface)
      throw new Error('Angular did not initialize the graph outlet.')
    const view = this.surface.createComponent(GraphComponent)
    this.component = view
    const graph = view.instance
    graph.ready.subscribe((engine) => this.ready(engine))
    graph.graphEvent.subscribe((event) => this.graphEventType.set(event.type))
    graph.selectionChange.subscribe((state) => this.select(state))
    graph.viewportChange.subscribe((state) =>
      this.zoom.set(state.zoom.toFixed(2))
    )
    graph.error.subscribe((error) => this.report(error))
    graph.nodeDoubleClick.subscribe(({ nodeId }) =>
      this.opened.set(String(nodeId))
    )
    graph.nodeClick.subscribe(({ nodeId, groupId }) =>
      this.lastInput.set(groupId ? `group ${groupId}` : `node ${nodeId}`)
    )
    graph.edgeClick.subscribe(({ edgeId }) =>
      this.lastInput.set(`edge ${edgeId}`)
    )
    graph.canvasClick.subscribe(() => this.lastInput.set('background'))
    graph.hoverChange.subscribe((target) => this.hovering.set(target !== null))
    graph.nodeDragStart.subscribe(({ nodeId }) =>
      this.lastInput.set(`drag ${nodeId}`)
    )
    graph.nodeDrag.subscribe(({ position }) =>
      this.lastInput.set(`drag to ${Math.round(position.x)}`)
    )
    graph.nodeDragEnd.subscribe(({ nodeId }) =>
      this.lastInput.set(`drop ${nodeId}`)
    )
    graph.nodeDragLifecycle.subscribe((event) => {
      if (event.phase === 'cancelled')
        this.lastInput.set(`drag cancelled: ${event.reason}`)
    })
    graph.panCancel.subscribe((reason) =>
      this.lastInput.set(`view stopped: ${reason}`)
    )
    graph.doubleClickZoomLifecycle.subscribe(({ phase }) =>
      this.lastInput.set(`zoom ${phase}`)
    )
    graph.longPress.subscribe(({ target }) =>
      this.lastInput.set(`held ${target?.type ?? 'background'}`)
    )
    graph.regionChange.subscribe(({ phase }) =>
      this.lastInput.set(`region ${phase}`)
    )
    graph.dragGroupReject.subscribe((reason) =>
      this.lastInput.set(`too many to drag: ${reason}`)
    )
    graph.contextMenu.subscribe(({ type }) => this.lastInput.set(type))
    graph.selectedRowChange.subscribe((row) =>
      this.lastInput.set(row ? `row ${row.rowId}` : 'no row')
    )
    graph.selectedRowPathChange.subscribe((path) => {
      if (path) this.lastInput.set(`${path.rows.length} rows`)
    })
    graph.collapsedGroupIdsChange.subscribe((ids) =>
      this.closedGroups.set(ids.join(', ') || 'None')
    )
    graph.collapsedNodeIdsChange.subscribe((ids) =>
      this.closedNodes.set(ids.join(', ') || 'None')
    )
    graph.pinnedNodeIdsChange.subscribe((ids) =>
      this.lastInput.set(`pinned ${ids.join(', ')}`)
    )
    graph.edgesSkipped.subscribe((edges) =>
      this.lastInput.set(`left out ${edges.length} edges`)
    )
    view.setInput('graph', this.graph)
    view.setInput('styleRules', styleRules)
    view.setInput('edgeAnchors', edgeAnchors)
    view.setInput('createLayout', this.createLayout)
    view.setInput('ariaLabel', 'Angular service graph')
    const itemList: ReturnType<GraphComponent['itemList']> = {
      label: 'Services and calls'
    }
    view.setInput('itemList', itemList)
    view.setInput('description', true)
    view.setInput('tooltip', true)
    view.setInput('highlightNeighbors', true)
    view.setInput('interactive', { wheelAction: 'zoom' })
    this.mounted.set(true)
    view.changeDetectorRef.detectChanges()
  }

  private publishGraph(graph: RawGraph): void {
    this.graph = graph
    this.component?.setInput('graph', graph)
  }

  toggleQueue(): void {
    const hidden = this.component?.instance.viewFilters() === hideQueue
    this.component?.setInput('viewFilters', hidden ? undefined : hideQueue)
    // Calls that went through the queue stay visible.
    const bridged = this.component?.instance.viewProjection() !== undefined
    this.component?.setInput(
      'viewProjection',
      bridged ? undefined : bridgeHiddenNodes()
    )
  }

  showApi(): void {
    const closeUp: GraphCenterOptions = { zoom: 1.5, durationMs: 300 }
    this.component?.instance.centerOnNode('api', closeUp)
  }

  showAll(): void {
    this.component?.instance.fitToView({ padding: 36, extent: 'rendered' })
  }

  measureImage(): void {
    const image = this.component?.instance.exportImage({ scope: 'graph' })
    const vector = this.component?.instance.exportSvg({ scope: 'graph' })
    this.imageSize.set(
      image
        ? `${image.width} by ${image.height} pixels` +
            (vector ? ', also as SVG' : '')
        : ''
    )
  }

  inspect(): void {
    const graph = this.component?.instance
    if (!graph) return
    this.inputSummary.set(
      graph.ariaLabel() +
        ', ' +
        graph.graph().nodes.length +
        ' nodes, ' +
        (graph.createLayout() ? 'layout configured' : 'no layout') +
        (graph.tooltip() ? ', tooltip' : '') +
        (graph.highlightNeighbors() ? ', neighbors' : '') +
        (graph.highlightNeighborsOn() === 'both' ? ' of the selection' : '') +
        (graph.layoutOptions() ? ', layout options' : '') +
        (graph.cursorFeedback() ? ', cursor' : '') +
        (graph.followNewNodes() ? ', follows new nodes' : '') +
        `, wheel: ${graph.interactive().wheelAction}`
    )
  }

  toggleParts(): void {
    const view = this.component
    const engine = window.graphspotlightExample
    if (!view || !engine || !this.outside || !this.below) return
    if (this.partSummary()) {
      this.outside.clear()
      this.below.clear()
      for (const input of ['groups', 'groupBackground', 'collapsible'])
        view.setInput(input, undefined)
      this.partSummary.set('')
      return
    }
    const graph = view.instance
    view.setInput('groups', [
      { id: 'backend', label: 'Backend', nodeIds: ['worker'] }
    ])
    view.setInput('groupBackground', { padding: 24 })
    view.setInput('collapsible', true)

    const controls = this.outside.createComponent(GraphControlsComponent)
    controls.setInput('engine', engine)
    controls.setInput('position', 'top-right')
    controls.setInput('orientation', 'horizontal')
    controls.setInput('labels', { group: 'Outside controls' })
    controls.setInput('fitOptions', { padding: 36 })
    const minimap = this.outside.createComponent(GraphMinimapComponent)
    minimap.setInput('engine', engine)
    minimap.setInput('position', 'top-left')
    minimap.setInput('width', 180)
    minimap.setInput('height', 120)
    minimap.setInput('label', 'Outside overview')
    minimap.setInput('appearance', { nodeMode: 'dots' })
    const panel = this.outside.createComponent(GraphPanelComponent)

    const timeline = this.below.createComponent(GraphTimelineComponent)
    const { instance: time } = timeline
    timeline.setInput('engine', engine)
    timeline.setInput('nodeTime', () => 2020)
    timeline.setInput('edgeTime', ({ id }: { id: string }) =>
      id === 'sends' ? 2024 : 2021
    )
    timeline.setInput('range', [2020, 2024])
    timeline.setInput('step', 2)
    timeline.setInput('defaultTime', 2024)
    timeline.setInput('playDurationMs', 4000)
    timeline.setInput('formatTime', (year: number) => `Year ${year}`)
    timeline.setInput('labels', { group: 'Outside timeline' })
    time.timeChange.subscribe((year) => this.timelineState.set(`${year}`))
    time.spanChange.subscribe((years) =>
      this.timelineState.set(years.join(' to '))
    )
    time.playingChange.subscribe((playing) =>
      this.timelineState.set(
        playing ? 'playing' : `paused at ${time.getTime()}`
      )
    )
    this.timeline = time
    this.explore(engine, this.below)

    const legend = this.below.createComponent(GraphLegendComponent)
    const { instance: key } = legend
    legend.setInput('engine', engine)
    legend.setInput('position', 'top-left')
    legend.setInput('label', 'Outside legend')
    legend.setInput('labels', { from: 'Lowest', to: 'Highest' })
    legend.setInput('sections', [
      {
        title: 'Direction',
        items: [
          {
            label: 'Sends',
            edge: ({ id }: { id: string }) => id === 'sends'
          }
        ]
      }
    ])

    const { instance: buttons } = controls
    const { instance: overview } = minimap
    const list = this.below.createComponent(GraphResultListComponent)
    list.setInput('label', 'Found services')
    list.setInput('state', {
      status: 'ready',
      message: '1 service found',
      rows: [
        {
          key: 'worker',
          target: { type: 'node', nodeId: 'worker' },
          label: 'Worker',
          description: null,
          available: true,
          unavailableReason: null
        }
      ]
    })
    const { instance: found } = list
    found.activate.subscribe((target) => {
      if (target.type === 'node') this.selected.set(String(target.nodeId))
    })
    this.partSummary.set(
      [
        `${graph.groups()?.length} group`,
        graph.groupBackground() && 'group background',
        graph.collapsible() && 'collapsible',
        graph.collapseControls() && 'collapse buttons',
        graph.collapseOnClick() || 'a click only selects',
        graph.rearrangeOnCollapse() && 'makes room after closing',
        graph.focusOnPointerDown() && 'takes the focus',
        `${found.label()}: ${found.state()?.rows.length} row`,
        `closed by the app: ${
          [
            ...(graph.collapsedGroupIds() ?? []),
            ...(graph.collapsedNodeIds() ?? []),
            ...(graph.defaultCollapsedGroupIds() ?? []),
            ...(graph.defaultCollapsedNodeIds() ?? [])
          ].length
        }`,
        graph.fitToViewOnLayout() === undefined && 'default fit',
        `${graph.pinnedNodeIds()?.length ?? 0} pinned`,
        graph.pinOnDrag() || 'dragging does not pin',
        graph.rerouteOnDrag() || 'dragging keeps the routes',
        graph.makeRoom() || 'known nodes stay',
        graph.overview() === undefined && 'overview when large',
        graph.invalidEdges() === 'skip' || 'every edge must be valid',
        graph.labels()?.mode ?? 'labels where they fit',
        graph.description() === true && 'describes itself',
        graph.visuals() ? 'own drawings' : 'built-in drawings',
        `${buttons.labels()?.group}: ${buttons.orientation()}, ${buttons.position()}`,
        buttons.showZoom() && buttons.showFitToView() && 'all buttons',
        buttons.showMove() && 'move button',
        buttons.showFullScreen() && 'full screen button',
        `padding ${buttons.fitOptions()?.padding}`,
        `${overview.label()}: ${overview.width()} by ${overview.height()}, ${overview.position()}`,
        overview.appearance() && 'own appearance',
        buttons.engine() === overview.engine() && 'same graph',
        `panel ${panel.instance.position()}`,
        time.engine() === engine && 'timeline',
        time.nodeTime() && time.edgeTime() && 'times',
        `${time.range()?.join(' to ')} by ${time.step()}`,
        `starts at ${time.formatTime()?.(Number(time.defaultTime()))}`,
        `${time.labels()?.group}, ${time.playDurationMs()} ms`,
        time.autoPlay() || 'waits for play',
        key.engine() === engine &&
          `${key.label()}: ${key.sections().length} section, ${key.position()}, ${key.labels()?.from} to ${key.labels()?.to}`
      ]
        .filter(Boolean)
        .join(' · ')
    )
  }

  /** Adds search, filter, details and a menu next to the graph. */
  private explore(engine: GraphEngine, outlet: ViewContainerRef): void {
    const search = outlet.createComponent(GraphSearchComponent)
    search.setInput('engine', engine)
    search.setInput('edges', true)
    search.setInput('maxResults', 5)
    search.setInput('zoom', 1.2)
    search.setInput('searchText', () => 'service')
    search.setInput('labels', { search: 'Search services' })
    const filter = outlet.createComponent(GraphFilterComponent)
    filter.setInput('engine', engine)
    filter.setInput('facets', [
      { label: 'Name', nodeValue: ({ id }: { id: string }) => id }
    ])
    filter.setInput('defaultHidden', {})
    filter.setInput('defaultRanges', {})
    filter.setInput('others', 'hide')
    filter.setInput('hideUnconnected', true)
    filter.setInput('labels', { filter: 'Filter services' })
    const details = outlet.createComponent(GraphDetailsComponent)
    search.setInput('openGroups', true)
    details.setInput('openGroups', true)
    details.setInput('engine', engine)
    details.setInput('labels', { connections: 'Calls' })
    const menu = outlet.createComponent(GraphContextMenuComponent)
    menu.setInput('engine', engine)
    menu.setInput('items', () => [{ label: 'Restart', onSelect() {} }])
    menu.setInput('labels', { canvas: 'Services' })
    const around = outlet.createComponent(GraphNeighborhoodComponent)
    around.setInput('engine', engine)
    around.setInput('nodeId', null)
    around.setInput('steps', 2)
    around.setInput('direction', 'both')
    around.setInput('others', 'fade')
    around.setInput('fitToView', false)

    const grid = outlet.createComponent(GraphGridComponent)
    grid.setInput('engine', engine)
    grid.setInput('pattern', 'dots')
    grid.setInput('size', { x: 40, y: 20 })
    grid.setInput('color', '#64748b')
    grid.setInput('opacity', 0.5)
    grid.setInput('thickness', 2)
    const merged = outlet.createComponent(GraphMergedEdgesComponent)
    merged.setInput('engine', engine)
    merged.setInput('by', () => 'call')
    merged.setInput('amount', () => 1)
    merged.setInput('label', false)
    merged.setInput('data', () => undefined)
    merged.setInput('minEdges', 3)
    merged.setInput('bothWays', true)
    merged.setInput('showAmount', false)
    merged.setInput('doubleClick', false)
    merged.setInput('defaultOpened', [])
    const loading = outlet.createComponent(GraphLoadingComponent)
    loading.setInput('engine', engine)
    loading.setInput('delayMs', 500)
    loading.setInput('cancelAfterMs', 5_000)
    loading.setInput('labels', { loading: 'Arranging the services' })
    const note = outlet.createComponent(GraphHiddenNoteComponent)
    note.setInput('engine', engine)
    note.setInput('labels', { showAll: 'Show every service' })
    note.setInput('filtered', true)
    const picker = outlet.createComponent(GraphStylePickerComponent)
    picker.setInput('engine', engine)
    picker.setInput('fields', [
      { label: 'Name', nodeValue: ({ id }: { id: string }) => id }
    ])
    picker.setInput('connections', true)
    picker.setInput('defaultColorBy', null)
    picker.setInput('defaultSizeBy', null)
    picker.setInput('colors', ['#1d4ed8', '#b45309'])
    picker.setInput('gradient', ['#93c5fd', '#1e3a8a'])
    picker.setInput('labels', { color: 'Color services' })
    const groups = outlet.createComponent(GraphGroupPickerComponent)
    groups.setInput('engine', engine)
    groups.setInput('position', 'static')
    groups.setInput('fields', [
      { label: 'Name', nodeValue: ({ id }: { id: string }) => id }
    ])
    groups.setInput('defaultGrouping', { groupBy: [] })
    groups.setInput('labels', { groupBy: 'Group services' })
    // Closed, because neither names an item.
    const popover = outlet.createComponent(GraphPopoverComponent)
    popover.setInput('engine', engine)
    popover.setInput('nodeId', null)
    popover.setInput('edgeId', null)
    popover.setInput('side', 'bottom')
    popover.setInput('labels', { close: 'Close popover' })

    // Closed as well.
    const toolbar = outlet.createComponent(GraphToolbarComponent)
    toolbar.setInput('engine', engine)
    toolbar.setInput('nodeIds', [])
    toolbar.setInput('edgeIds', [])
    toolbar.setInput('side', 'bottom')
    toolbar.setInput('items', () => [{ label: 'Restart', onSelect() {} }])
    toolbar.setInput('labels', { back: 'Back to the buttons' })
    // Chooses no edge, because this page has no template for them.
    const onEdges = outlet.createComponent(GraphEdgeContentComponent)
    onEdges.setInput('engine', engine)
    onEdges.setInput('when', () => false)
    onEdges.setInput('at', 0.25)
    onEdges.setInput('fixedSize', true)
    onEdges.setInput('keepLabel', true)
    onEdges.setInput('minZoom', 0.5)
    const ownLines = outlet.createComponent(GraphEdgeLineComponent)
    ownLines.setInput('engine', engine)
    ownLines.setInput('when', () => false)
    ownLines.setInput('minZoom', 0.4)

    const finder = outlet.createComponent(GraphPathFinderComponent)
    finder.setInput('engine', engine)
    finder.setInput('sourceId', null)
    finder.setInput('targetId', null)
    finder.setInput('moreIds', [])
    finder.setInput('connect', connectNodes)
    finder.setInput('direction', 'out')
    finder.setInput('weight', () => 2)
    finder.setInput('formatWeight', (sum: number) => `${sum} ms`)
    finder.setInput('maxSteps', 6)
    finder.setInput('maxPaths', 4)
    finder.setInput('fitToView', false)
    finder.setInput('defaultOpen', false)
    finder.setInput('labels', { title: 'Find a call path' })
    const expand = outlet.createComponent(GraphExpandComponent)
    expand.setInput('engine', engine)
    expand.setInput('load', () => ({ nodes: [] }))
    expand.setInput('neighborCount', () => 0)
    expand.setInput('pageSize', 5)
    expand.setInput('buttons', 'none')
    expand.setInput('doubleClick', false)
    expand.setInput('fitToView', false)
    expand.setInput('makeRoom', true)
    expand.setInput('defaultOpened', [])
    expand.setInput('labels', { show: 'Show callers' })
    const history = outlet.createComponent(GraphHistoryComponent)
    history.setInput('engine', engine)
    history.setInput('parts', ['filter', 'selection'])
    history.setInput('maxSteps', 20)
    history.setInput('keys', false)
    history.setInput('defaultState', { steps: [], current: -1 })
    history.setInput('labels', { group: 'What you did' })
    const words = outlet.createComponent(GraphDescriptionComponent)
    words.setInput('engine', engine)
    words.setInput(
      'text',
      ({ nodeCount }: { nodeCount: number }) => `${nodeCount} services in words`
    )

    // Without an earlier version, it stays away.
    const versions = outlet.createComponent(GraphChangesComponent)
    versions.setInput('engine', engine)
    versions.setInput('before', null)
    versions.setInput('defaultVersion', 'after')
    versions.setInput('defaultUnchanged', 'hide')
    versions.setInput('openGroups', true)
    versions.setInput('defaultOpen', true)
    versions.setInput('fields', () => null)
    versions.setInput('formatValue', String)
    versions.setInput('labels', { title: 'Changed services' })

    const table = outlet.createComponent(GraphTableComponent)
    table.setInput('engine', engine)
    table.setInput('nodeColumns', [
      { label: 'Service', value: (node: { label?: string }) => node.label }
    ])
    table.setInput('edgeColumns', false)
    table.setInput('defaultItems', 'nodes')
    table.setInput('defaultSort', { column: 'Service' })
    table.setInput('zoom', 1.5)
    table.setInput('openGroups', false)
    table.setInput('fileName', 'services.csv')
    table.setInput('labels', { nodes: 'All services' })

    const { instance: compared } = versions
    const analysis = outlet.createComponent(GraphAnalysisComponent)
    analysis.setInput('engine', engine)
    analysis.setInput('position', 'bottom-right')
    analysis.setInput('questions', [createConnectionsQuestion()])
    analysis.setInput('defaultQuestion', null)
    analysis.setInput('zoom', 1.4)
    analysis.setInput('openGroups', true)
    analysis.setInput('labels', { group: 'Ask about services' })

    const patterns = outlet.createComponent(GraphPatternFinderComponent)
    patterns.setInput('engine', engine)
    patterns.setInput('position', 'bottom-left')
    patterns.setInput('find', findPatternInSlices)
    patterns.setInput('shapes', [createTriangleSearch()])
    patterns.setInput('fields', [
      { label: 'Name', nodeValue: ({ label }: { label?: string }) => label }
    ])
    patterns.setInput('defaultFields', ['Name'])
    patterns.setInput('maxMatches', 50)
    patterns.setInput('fitToView', false)
    patterns.setInput('openGroups', true)
    patterns.setInput('defaultOpen', false)
    patterns.setInput('labels', { title: 'Find call patterns' })

    // An empty registry: people can add the first note.
    const pinned = outlet.createComponent(GraphNotesComponent)
    pinned.setInput('engine', engine)
    pinned.setInput('position', 'bottom-left')
    pinned.setInput('notes', createGraphAnnotations())
    // The list makes its own layer.
    pinned.setInput('layer', undefined)
    pinned.setInput('types', [{ id: 'risk', name: 'Risk' }])
    pinned.setInput('author', 'Ana')
    pinned.setInput('readOnly', false)
    pinned.setInput('defaultOpen', false)
    pinned.setInput('defaultState', 'open')
    pinned.setInput('defaultSort', 'newest')
    pinned.setInput('openGroups', true)
    pinned.setInput('formatTime', String)
    pinned.setInput('labels', { title: 'Service notes' })

    const stops = outlet.createComponent(GraphSavedViewsComponent)
    stops.setInput('engine', engine)
    stops.setInput('position', 'bottom-left')
    stops.setInput('defaultViews', [])
    stops.setInput('defaultViewId', undefined)
    stops.setInput('defaultOpen', false)
    stops.setInput('readOnly', true)
    stops.setInput('positions', false)
    stops.setInput('labels', { title: 'Service views' })
    const { instance: tour } = stops
    let views = ''
    tour.viewsChange.subscribe((all) => {
      views = all.map(({ name, view }) => `${name} ${typeof view}`).join()
    })
    tour.save('First')
    tour.setViews([...tour.getViews()])

    const arranged = outlet.createComponent(GraphLayoutPickerComponent)
    arranged.setInput('engine', engine)
    arranged.setInput('position', 'top-right')
    arranged.setInput('layouts', ['top-down', 'circle'])
    arranged.setInput('defaultChoice', null)
    arranged.setInput('defaultOpen', false)
    arranged.setInput('layoutOptions', { animate: false })
    arranged.setInput('labels', { title: 'Service layout' })
    const { instance: order } = arranged
    let arrangements = 0
    order.choiceChange.subscribe(() => arrangements++)
    void order.setChoice(order.getChoice())

    const { instance: noted } = pinned
    const { instance: asked } = analysis
    const { instance: shape } = patterns
    const { instance: way } = finder
    const { instance: rows } = table
    const { instance: callers } = expand
    const { instance: thick } = merged
    const events = outlet.createComponent(GraphEventTimelineComponent)
    events.setInput('engine', engine)
    events.setInput('edgeTime', () => [2020, { from: 2022, to: 2023 }])
    events.setInput('groupBy', () => 'Services')
    events.setInput('defaultSort', 'events')
    events.setInput('defaultPinned', [])
    events.setInput('defaultRange', [2020, 2021])
    events.setInput('fadeOutside', false)
    events.setInput('formatTime', (year: number) => `Year ${year}`)
    events.setInput('labels', { timeline: 'Calls by year' })
    const heard: string[] = []
    events.instance.rangeChange.subscribe(([from]) => heard.push(`${from}`))
    events.instance.pinnedChange.subscribe((ids) => heard.push(`${ids.length}`))

    const { instance: dates } = events
    const { instance: past } = history
    const { instance: text } = words
    const { instance: wait } = loading
    const { instance: bubble } = popover
    const { instance: tools } = toolbar
    const { instance: lines } = onEdges
    const { instance: course } = ownLines
    const { instance: field } = search
    const { instance: list } = filter
    const { instance: panel } = details
    const { instance: actions } = menu
    const { instance: focus } = around
    const { instance: undo } = note
    const { instance: paper } = grid
    const { instance: look } = picker
    const { instance: sort } = groups
    field.result.subscribe(({ type }) => this.explored.set(`Found a ${type}`))
    list.hiddenChange.subscribe((hidden) =>
      this.explored.set(`Hidden: ${JSON.stringify(hidden)}`)
    )
    panel.itemChange.subscribe((item) => {
      if (!item) this.explored.set('Details closed')
    })
    bubble.closed.subscribe(() => this.explored.set('Popover closed'))
    bubble.itemChange.subscribe((item) => {
      if (item) this.explored.set(`Popover at a ${item.type}`)
    })
    tools.itemsChange.subscribe((items) =>
      this.explored.set(`Toolbar at ${items.length} items`)
    )
    list.rangesChange.subscribe((ranges) =>
      this.explored.set(`Ranges: ${JSON.stringify(ranges)}`)
    )
    undo.hiddenItemsChange.subscribe(({ nodeIds }) =>
      this.explored.set(`${nodeIds.length} hidden`)
    )
    look.choiceChange.subscribe(({ colorBy }) =>
      this.explored.set(`Colors show ${colorBy}`)
    )
    sort.groupingChange.subscribe(({ groupBy }) =>
      this.explored.set(`Grouped by ${groupBy.join(', ')}`)
    )
    way.pathChange.subscribe(({ path }) =>
      this.explored.set(`Path with ${path?.nodeIds.length ?? 0} nodes`)
    )
    past.historyChange.subscribe(({ steps, current }) => {
      if (current < steps.length - 1) this.explored.set('Went back')
    })
    thick.openedChange.subscribe((ids) =>
      this.explored.set(`${ids.length} lines open`)
    )
    thick.open('none')
    thick.close()
    callers.openedChange.subscribe((ids) =>
      this.explored.set(`${ids.length} services show callers`)
    )
    focus.focusChange.subscribe(({ nodeId }) =>
      this.explored.set(`Focus on ${nodeId ?? 'nothing'}`)
    )
    // Nothing to compare, so these change nothing that people see.
    compared.changesChange.subscribe((changes) =>
      this.explored.set(changes ? 'Changes found' : 'Nothing to compare')
    )
    compared.next()
    compared.previous()
    compared.setVersion('after')
    asked.answerChange.subscribe(({ questionId }) =>
      this.explored.set(`Answered ${questionId ?? 'nothing'}`)
    )
    asked.ask(null)
    shape.matchChange.subscribe((change) =>
      this.explored.set(`${change?.matches.length ?? 0} places`)
    )
    shape.open()
    shape.close()
    // Closed again at once, because this page shows only that it is there.
    way.open({ sourceId: null, targetId: null, moreIds: [] })
    // What the template of a menu would get.
    let shown: GraphContextMenuContext | null = null
    actions.openChange.subscribe((target) => {
      shown = target && {
        $implicit: target,
        close: () => actions.close()
      }
    })
    if (actions.open(null) && shown) {
      const { $implicit, close }: GraphContextMenuContext = shown
      if ($implicit.type === 'canvas') close()
    }
    way.close()
    this.search = field
    this.filter = list
    this.exploreSummary.set(
      [
        field.engine() === engine &&
          list.engine() === engine &&
          panel.engine() === engine &&
          actions.engine() === engine &&
          focus.engine() === engine &&
          wait.engine() === engine &&
          bubble.engine() === engine &&
          tools.engine() === engine &&
          lines.engine() === engine &&
          course.engine() === engine &&
          undo.engine() === engine &&
          look.engine() === engine &&
          sort.engine() === engine &&
          way.engine() === engine &&
          past.engine() === engine &&
          text.engine() === engine &&
          paper.engine() === engine &&
          rows.engine() === engine &&
          callers.engine() === engine &&
          thick.engine() === engine &&
          compared.engine() === engine &&
          asked.engine() === engine &&
          shape.engine() === engine &&
          noted.engine() === engine &&
          tour.engine() === engine &&
          order.engine() === engine &&
          dates.engine() === engine &&
          'same graph',
        `${field.labels()?.search} at ${field.position()}`,
        `${field.maxResults()} results, zoom ${field.zoom()}`,
        field.edges() && field.searchText() && 'edges and own text',
        `${list.labels()?.filter} at ${list.position()}`,
        `${list.facets().length} list`,
        list.defaultHidden() && !list.defaultOpen() && 'closed',
        list.defaultRanges() &&
          list.hideUnconnected() &&
          `${list.others()} the rest`,
        `${undo.labels()?.showAll} at the ${undo.position()}`,
        undo.filtered() && 'counts filtered nodes',
        `${look.labels()?.color} at ${look.position()}`,
        look.defaultColorBy() === null &&
          look.defaultSizeBy() === null &&
          look.connections() &&
          `${look.fields().length} field, ${look.colors()?.length} colors, from ${look.gradient()?.[0]}`,
        sort.defaultGrouping()?.groupBy?.length === 0 &&
          `${sort.labels()?.groupBy} at ${sort.position()}, ${sort.fields().length} field`,
        `${panel.labels()?.connections} at ${panel.position()}`,
        panel.fields() && panel.connections() && 'fields and neighbors',
        field.openGroups() && panel.openGroups() && 'opens groups',
        `menu for ${actions.labels()?.canvas}: ${
          [
            actions.items()?.(
              { type: 'canvas', position: { x: 0, y: 0 } },
              engine
            )
          ].flat().length
        } entry`,
        `${focus.steps()} steps ${focus.direction()} ways, ${focus.others()} others`,
        focus.nodeId() === null && !focus.fitToView() && 'no focus yet',
        `${paper.pattern()} ${JSON.stringify(paper.size())} apart in ${paper.color()}, ${paper.thickness()} px, ${paper.opacity()} strong`,
        `${wait.labels()?.loading} after ${wait.delayMs()} ms, with a way out after ${wait.cancelAfterMs()} ms`,
        bubble.nodeId() === null &&
          bubble.edgeId() === null &&
          bubble.header() &&
          bubble.fields() &&
          `${bubble.labels()?.close} at the ${bubble.side()}`,
        tools.nodeIds()?.length === 0 &&
          tools.edgeIds()?.length === 0 &&
          `${tools.labels()?.back} at the ${tools.side()}, ${tools.items()?.([], engine).length} button`,
        lines.when() &&
          lines.fixedSize() &&
          lines.keepLabel() &&
          `content at ${lines.at()} of a line from zoom ${lines.minZoom()}`,
        course.when() && `own lines from zoom ${course.minZoom()}`,
        `${way.labels()?.title} at ${way.position()}`,
        way.sourceId() === null &&
          way.targetId() === null &&
          way.moreIds()?.length === 0 &&
          way.connect() === connectNodes &&
          !way.defaultOpen() &&
          !way.openGroups() &&
          !way.fitToView() &&
          way.weight() &&
          `${way.maxPaths()} paths ${way.direction()} of ${way.maxSteps()} steps, ${way.formatWeight()?.(2)} each`,
        `${past.labels()?.group} at the ${past.position()}`,
        !past.keys() &&
          `${past.maxSteps()} steps of ${past.parts()?.join(' and ')}, ${past.defaultState()?.steps.length} stored`,
        !past.back() && !past.forward() && 'nothing to go back to',
        text.text() && `description at ${text.position()}`,
        compared.before() === null &&
          compared.defaultOpen() &&
          compared.openGroups() &&
          compared.fields() &&
          compared.formatValue() === String &&
          `${compared.labels()?.title} at ${compared.position()}, ${compared.defaultVersion()}, ${compared.defaultUnchanged()} the rest`,
        rows.nodeColumns() &&
          rows.edgeColumns() === false &&
          !rows.openGroups() &&
          `${rows.labels()?.nodes} in a table of ${rows.defaultItems()} by ${rows.defaultSort()?.column}, zoom ${rows.zoom()}, ${rows.fileName()}`,
        thick.by() &&
          thick.amount() &&
          thick.data() &&
          thick.label() === false &&
          !thick.showAmount() &&
          thick.bothWays() &&
          !thick.doubleClick() &&
          thick.defaultOpened()?.length === 0 &&
          `lines from ${thick.minEdges()} edges, ${thick.getOpened().length} open`,
        callers.load() &&
          callers.neighborCount() &&
          callers.defaultOpened()?.length === 0 &&
          !callers.doubleClick() &&
          !callers.fitToView() &&
          callers.makeRoom() &&
          `${callers.labels()?.show} ${callers.pageSize()} at a time, buttons ${callers.buttons()}`,
        asked.openGroups() &&
          asked.defaultQuestion() === null &&
          asked.getQuestion() === null &&
          `${asked.labels()?.group} at ${asked.position()}, ${asked.questions().length} question, zoom ${asked.zoom()}`,
        shape.find() === findPatternInSlices &&
          !shape.fitToView() &&
          shape.openGroups() &&
          !shape.defaultOpen() &&
          `${shape.labels()?.title} at ${shape.position()}, ${shape.shapes()?.length} shape, ${shape.fields()?.length} field, ${shape.defaultFields()?.length} chosen, ${shape.maxMatches()} places`,
        !noted.readOnly() &&
          !noted.layer() &&
          !noted.defaultOpen() &&
          noted.openGroups() &&
          noted.formatTime()?.(5) === '5' &&
          `${noted.labels()?.title} at ${noted.position()}, ${noted.notes().capture().annotations.length} of ${noted.types()?.length} type by ${noted.author()}, ${noted.defaultState()} and ${noted.defaultSort()} first`,
        tour.readOnly() &&
          !tour.positions() &&
          !tour.defaultOpen() &&
          !tour.defaultViewId() &&
          !tour.open('unknown') &&
          `${tour.labels()?.title} at ${tour.position()}, ${tour.defaultViews()?.length} at first, ${views || 'none'} now`,
        !order.defaultOpen() &&
          order.defaultChoice() === null &&
          `${order.labels()?.title} at ${order.position()}, ${order.layouts()?.length} layouts, ${order.getChoice() ?? 'original'}, ${order.layoutOptions()?.animate ? 'moving' : 'not moving'}, ${arrangements} changes`,
        dates.edgeTime() &&
          dates.groupBy() &&
          dates.defaultPinned()?.length === 0 &&
          !dates.fadeOutside() &&
          dates.getRange() === null &&
          heard.length === 0 &&
          `${dates.labels()?.timeline} by ${dates.defaultSort()} from ${dates.formatTime()?.(Number(dates.defaultRange()?.[0]))}`
      ]
        .filter(Boolean)
        .join(' · ')
    )
  }

  find(): void {
    this.search?.focus()
  }

  toggleMail(): void {
    const isHidden = this.filter?.getHidden()['Name'] !== undefined
    this.filter?.setHidden(isHidden ? {} : { Name: ['mail'] })
  }

  stepBack(): void {
    this.timeline?.setTime((this.timeline.getTime() ?? 2024) - 2)
  }

  togglePlaying(): void {
    if (this.timeline?.isPlaying()) this.timeline.pause()
    else this.timeline?.play()
  }

  inspectOwnership(): void {
    // Angular owns the compiled declarations. Inspect registration through its public reflection API.
    const declaration = 'ɵcmp' in GraphComponent && GraphComponent.ɵcmp
    const factory = 'ɵfac' in GraphComponent ? GraphComponent.ɵfac : undefined
    const mounted = this.component?.instance instanceof GraphComponent
    const registration = reflectComponentType(GraphComponent)
    let direct = 'direct construction requires Angular injection'
    for (const construct of [
      () => new GraphComponent(),
      () => new GraphControlsComponent(),
      () => new GraphLegendComponent(),
      () => new GraphMinimapComponent(),
      () => new GraphTimelineComponent(),
      () => new GraphSearchComponent(),
      () => new GraphFilterComponent(),
      () => new GraphDetailsComponent(),
      () => new GraphContextMenuComponent(),
      () => new GraphGridComponent(),
      () => new GraphNeighborhoodComponent(),
      () => new GraphLoadingComponent(),
      () => new GraphMergedEdgesComponent(),
      () => new GraphToolbarComponent(),
      () => new GraphPopoverComponent(),
      () => new GraphEdgeContentComponent(),
      () => new GraphEdgeLineComponent(),
      () => new GraphHiddenNoteComponent(),
      () => new GraphStylePickerComponent(),
      () => new GraphGroupPickerComponent(),
      () => new GraphPathFinderComponent(),
      () => new GraphExpandComponent(),
      () => new GraphHistoryComponent(),
      () => new GraphDescriptionComponent(),
      () => new GraphChangesComponent(),
      () => new GraphTableComponent(),
      () => new GraphAnalysisComponent(),
      () => new GraphPatternFinderComponent(),
      () => new GraphNotesComponent(),
      () => new GraphResultListComponent(),
      () => new GraphLayoutPickerComponent(),
      () => new GraphSavedViewsComponent(),
      () => new GraphEventTimelineComponent(),
      () => new GraphNodeDirective(),
      () => new GraphEdgeDirective(),
      () => new GraphEdgeLineDirective(),
      () => new GraphRowDirective()
    ])
      try {
        construct()
        direct = 'unexpected direct mount'
      } catch (error) {
        if (!(error instanceof Error) || !error.message.includes('NG0203'))
          throw error
      }
    const parts = [
      'ɵcmp' in GraphControlsComponent && GraphControlsComponent.ɵcmp,
      'ɵfac' in GraphControlsComponent && GraphControlsComponent.ɵfac,
      'ɵcmp' in GraphLegendComponent && GraphLegendComponent.ɵcmp,
      'ɵfac' in GraphLegendComponent && GraphLegendComponent.ɵfac,
      'ɵcmp' in GraphMinimapComponent && GraphMinimapComponent.ɵcmp,
      'ɵfac' in GraphMinimapComponent && GraphMinimapComponent.ɵfac,
      'ɵcmp' in GraphPanelComponent && GraphPanelComponent.ɵcmp,
      'ɵfac' in GraphPanelComponent && GraphPanelComponent.ɵfac,
      'ɵcmp' in GraphTimelineComponent && GraphTimelineComponent.ɵcmp,
      'ɵfac' in GraphTimelineComponent && GraphTimelineComponent.ɵfac,
      'ɵcmp' in GraphSearchComponent && GraphSearchComponent.ɵcmp,
      'ɵfac' in GraphSearchComponent && GraphSearchComponent.ɵfac,
      'ɵcmp' in GraphFilterComponent && GraphFilterComponent.ɵcmp,
      'ɵfac' in GraphFilterComponent && GraphFilterComponent.ɵfac,
      'ɵcmp' in GraphDetailsComponent && GraphDetailsComponent.ɵcmp,
      'ɵfac' in GraphDetailsComponent && GraphDetailsComponent.ɵfac,
      'ɵcmp' in GraphContextMenuComponent && GraphContextMenuComponent.ɵcmp,
      'ɵfac' in GraphContextMenuComponent && GraphContextMenuComponent.ɵfac,
      'ɵcmp' in GraphGridComponent && GraphGridComponent.ɵcmp,
      'ɵfac' in GraphGridComponent && GraphGridComponent.ɵfac,
      'ɵcmp' in GraphNeighborhoodComponent && GraphNeighborhoodComponent.ɵcmp,
      'ɵfac' in GraphNeighborhoodComponent && GraphNeighborhoodComponent.ɵfac,
      'ɵcmp' in GraphMergedEdgesComponent && GraphMergedEdgesComponent.ɵcmp,
      'ɵfac' in GraphMergedEdgesComponent && GraphMergedEdgesComponent.ɵfac,
      'ɵcmp' in GraphLoadingComponent && GraphLoadingComponent.ɵcmp,
      'ɵfac' in GraphLoadingComponent && GraphLoadingComponent.ɵfac,
      'ɵcmp' in GraphToolbarComponent && GraphToolbarComponent.ɵcmp,
      'ɵfac' in GraphToolbarComponent && GraphToolbarComponent.ɵfac,
      'ɵcmp' in GraphPopoverComponent && GraphPopoverComponent.ɵcmp,
      'ɵcmp' in GraphEdgeLineComponent && GraphEdgeLineComponent.ɵcmp,
      'ɵfac' in GraphEdgeLineComponent && GraphEdgeLineComponent.ɵfac,
      'ɵdir' in GraphEdgeLineDirective && GraphEdgeLineDirective.ɵdir,
      'ɵfac' in GraphEdgeLineDirective && GraphEdgeLineDirective.ɵfac,
      'ɵcmp' in GraphEdgeContentComponent && GraphEdgeContentComponent.ɵcmp,
      'ɵfac' in GraphEdgeContentComponent && GraphEdgeContentComponent.ɵfac,
      'ɵfac' in GraphPopoverComponent && GraphPopoverComponent.ɵfac,
      'ɵcmp' in GraphHiddenNoteComponent && GraphHiddenNoteComponent.ɵcmp,
      'ɵfac' in GraphHiddenNoteComponent && GraphHiddenNoteComponent.ɵfac,
      'ɵcmp' in GraphStylePickerComponent && GraphStylePickerComponent.ɵcmp,
      'ɵfac' in GraphStylePickerComponent && GraphStylePickerComponent.ɵfac,
      'ɵcmp' in GraphGroupPickerComponent && GraphGroupPickerComponent.ɵcmp,
      'ɵfac' in GraphGroupPickerComponent && GraphGroupPickerComponent.ɵfac,
      'ɵcmp' in GraphPathFinderComponent && GraphPathFinderComponent.ɵcmp,
      'ɵfac' in GraphPathFinderComponent && GraphPathFinderComponent.ɵfac,
      'ɵcmp' in GraphExpandComponent && GraphExpandComponent.ɵcmp,
      'ɵfac' in GraphExpandComponent && GraphExpandComponent.ɵfac,
      'ɵcmp' in GraphHistoryComponent && GraphHistoryComponent.ɵcmp,
      'ɵfac' in GraphHistoryComponent && GraphHistoryComponent.ɵfac,
      'ɵcmp' in GraphDescriptionComponent && GraphDescriptionComponent.ɵcmp,
      'ɵfac' in GraphDescriptionComponent && GraphDescriptionComponent.ɵfac,
      'ɵcmp' in GraphChangesComponent && GraphChangesComponent.ɵcmp,
      'ɵfac' in GraphChangesComponent && GraphChangesComponent.ɵfac,
      'ɵcmp' in GraphTableComponent && GraphTableComponent.ɵcmp,
      'ɵfac' in GraphTableComponent && GraphTableComponent.ɵfac,
      'ɵcmp' in GraphAnalysisComponent && GraphAnalysisComponent.ɵcmp,
      'ɵfac' in GraphAnalysisComponent && GraphAnalysisComponent.ɵfac,
      'ɵcmp' in GraphPatternFinderComponent && GraphPatternFinderComponent.ɵcmp,
      'ɵfac' in GraphPatternFinderComponent && GraphPatternFinderComponent.ɵfac,
      'ɵcmp' in GraphResultListComponent && GraphResultListComponent.ɵcmp,
      'ɵfac' in GraphResultListComponent && GraphResultListComponent.ɵfac,
      'ɵcmp' in GraphLayoutPickerComponent && GraphLayoutPickerComponent.ɵcmp,
      'ɵfac' in GraphLayoutPickerComponent && GraphLayoutPickerComponent.ɵfac,
      'ɵcmp' in GraphSavedViewsComponent && GraphSavedViewsComponent.ɵcmp,
      'ɵfac' in GraphSavedViewsComponent && GraphSavedViewsComponent.ɵfac,
      'ɵcmp' in GraphNotesComponent && GraphNotesComponent.ɵcmp,
      'ɵfac' in GraphNotesComponent && GraphNotesComponent.ɵfac,
      'ɵcmp' in GraphEventTimelineComponent && GraphEventTimelineComponent.ɵcmp,
      'ɵfac' in GraphEventTimelineComponent && GraphEventTimelineComponent.ɵfac,
      'ɵdir' in GraphNodeDirective && GraphNodeDirective.ɵdir,
      'ɵdir' in GraphEdgeDirective && GraphEdgeDirective.ɵdir,
      'ɵfac' in GraphEdgeDirective && GraphEdgeDirective.ɵfac,
      'ɵfac' in GraphNodeDirective && GraphNodeDirective.ɵfac,
      'ɵdir' in GraphRowDirective && GraphRowDirective.ɵdir,
      'ɵfac' in GraphRowDirective && GraphRowDirective.ɵfac
    ].filter(Boolean)
    this.ownership.set(
      [
        registration?.selector,
        registration?.isStandalone ? 'standalone' : 'module component',
        declaration && typeof factory === 'function' && mounted
          ? 'compiled graph mounted'
          : 'missing compiled graph',
        `${parts.length / 2} compiled building blocks`,
        direct
      ]
        .filter(Boolean)
        .join(' · ')
    )
  }

  tryInvalidGraph(): void {
    this.error.set('')
    this.publishGraph({ nodes: [{ id: 'api' }, { id: 'api' }] })
  }

  toggle(): void {
    if (this.component) {
      this.outside?.clear()
      this.below?.clear()
      this.partSummary.set('')
      this.closedGroups.set('None')
      this.closedNodes.set('None')
      this.component.destroy()
      this.component = undefined
      delete window.graphspotlightExample
      this.initialized.set(false)
      this.mounted.set(false)
    } else {
      this.mount()
    }
  }
  expand(): void {
    this.error.set('')
    this.publishGraph({
      ...initial,
      nodes: [...initial.nodes, { id: 'queue', label: 'Queue' }],
      edges: [
        ...(initial.edges ?? []),
        { id: 'dispatch', source: 'worker', target: 'queue' }
      ]
    })
  }
  ready(engine: GraphEngine): void {
    this.initialized.set(true)
    // Frame the node bodies and their labels, including after a phone rotates.
    const fit = () => engine.fitToView({ padding: 36, extent: 'rendered' })
    engine.onLifecycle('layout:completed', fit)
    engine.onLifecycle('render:after', ({ reasons }) => {
      if (reasons.includes('resize')) fit()
    })
    window.graphspotlightExample = engine
  }
  select(state: SelectionState): void {
    this.selected.set(state.selectedNodeIds.join(', ') || 'None')
  }
  report(error: unknown): void {
    this.error.set(String(error))
  }
}

void bootstrapApplication(Example, {
  providers: [provideZonelessChangeDetection()]
})
