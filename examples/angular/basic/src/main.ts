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
import type { GraphEngine } from '@graphspotlight/engine'
import type { RawGraph } from '@graphspotlight/core'
import { GraphComponent } from '@graphspotlight/angular'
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
    { id: 'worker', label: 'Worker' }
  ],
  edges: [{ id: 'calls', source: 'api', target: 'worker' }]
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
// Edges end at the top of a node instead of at the nearest point.
const edgeAnchors: ReturnType<GraphComponent['edgeAnchors']> = ({
  target
}) => ({
  target: {
    x: target.position.x,
    y: target.position.y - target.size.height / 2
  }
})
const hideQueue: ReturnType<GraphComponent['viewFilters']> = [
  { id: 'queue', kind: 'node-filter', predicate: ({ id }) => id !== 'queue' }
]

@Component({
  selector: 'example-app',
  standalone: true,
  template: `
    <h1>Angular graph</h1>
    <button (click)="toggle()">
      {{ mounted() ? 'Unmount graph' : 'Mount graph' }}
    </button>
    <button (click)="expand()">Add queue</button>
    <button (click)="toggleQueue()">Hide or show queue</button>
    <button (click)="inspect()">Inspect bound inputs</button>
    <button (click)="inspectOwnership()">Inspect Angular ownership</button>
    <button (click)="tryInvalidGraph()">Reject an invalid graph</button>
    <output aria-label="Binding readiness">{{
      initialized() ? 'Ready' : 'Waiting for mount'
    }}</output>
    <output aria-label="Bound inputs">{{ inputSummary() }}</output>
    <output aria-label="Angular ownership">{{ ownership() }}</output>
    <output aria-label="Opened node">{{ opened() }}</output>
    <output aria-label="Graph event">{{ graphEventType() }}</output>
    <output aria-label="Viewport zoom">{{ zoom() }}</output>
    <output aria-label="Disposed layout count">{{ disposedLayouts() }}</output>
    <output aria-label="Selection">{{ selected() }}</output>
    @if (error()) {
      <p role="alert">{{ error() }}</p>
    }
    <div style="width: min(100%, 48rem); height: 22rem; border: 1px solid;">
      <ng-container #surface></ng-container>
    </div>
  `
})
class Example {
  @ViewChild('surface', { read: ViewContainerRef, static: true })
  private surface?: ViewContainerRef
  private component: ComponentRef<GraphComponent> | undefined
  private graph = initial
  readonly mounted = signal(true)
  readonly selected = signal('None')
  readonly opened = signal('None')
  readonly error = signal('')
  readonly initialized = signal(false)
  readonly graphEventType = signal('None')
  readonly zoom = signal('1.00')
  readonly inputSummary = signal('')
  readonly ownership = signal('')
  readonly disposedLayouts = signal(0)
  readonly createLayout: NonNullable<
    ReturnType<GraphComponent['createLayout']>
  > = () => {
    const layout = createBrowserWorkerForceLayout({ iterations: 12 })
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
    view.setInput('graph', this.graph)
    view.setInput('styleRules', styleRules)
    view.setInput('edgeAnchors', edgeAnchors)
    view.setInput('createLayout', this.createLayout)
    view.setInput('ariaLabel', 'Angular service graph')
    const itemList: ReturnType<GraphComponent['itemList']> = {
      label: 'Services and calls'
    }
    view.setInput('itemList', itemList)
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
        (graph.cursorFeedback() ? ', cursor' : '') +
        `, wheel: ${graph.interactive().wheelAction}`
    )
  }

  inspectOwnership(): void {
    // Angular owns the compiled declarations. Inspect registration through its public reflection API.
    const declaration = 'ɵcmp' in GraphComponent && GraphComponent.ɵcmp
    const factory = 'ɵfac' in GraphComponent ? GraphComponent.ɵfac : undefined
    const mounted = this.component?.instance instanceof GraphComponent
    const registration = reflectComponentType(GraphComponent)
    let direct = 'unexpected direct mount'
    try {
      new GraphComponent()
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes('NG0203'))
        throw error
      direct = 'direct construction requires Angular injection'
    }
    this.ownership.set(
      [
        registration?.selector,
        registration?.isStandalone ? 'standalone' : 'module component',
        declaration && typeof factory === 'function' && mounted
          ? 'compiled graph mounted'
          : 'missing compiled graph',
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
