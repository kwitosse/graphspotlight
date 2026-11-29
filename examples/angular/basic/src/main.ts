import '@angular/compiler'
import {
  Component,
  provideZonelessChangeDetection,
  signal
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

@Component({
  selector: 'example-app',
  standalone: true,
  imports: [GraphComponent],
  template: `
    <h1>Angular graph</h1>
    <button (click)="toggle()">
      {{ mounted() ? 'Unmount graph' : 'Mount graph' }}
    </button>
    <button (click)="expand()">Add queue</button>
    <output aria-label="Selection">{{ selected() }}</output>
    @if (error()) {
      <p role="alert">{{ error() }}</p>
    }
    <div style="width: min(100%, 48rem); height: 22rem; border: 1px solid;">
      @if (mounted()) {
        <graphspotlight-graph
          [graph]="graph()"
          [createLayout]="createLayout"
          (ready)="ready($event)"
          (selectionChange)="select($event)"
          (error)="report($event)"
        />
      }
    </div>
  `
})
class Example {
  readonly graph = signal(initial)
  readonly mounted = signal(true)
  readonly selected = signal('None')
  readonly error = signal('')
  readonly createLayout = () =>
    createBrowserWorkerForceLayout({ iterations: 12 })

  toggle(): void {
    if (this.mounted()) delete window.graphspotlightExample
    this.mounted.update((mounted) => !mounted)
  }
  expand(): void {
    this.graph.set({
      ...initial,
      nodes: [...initial.nodes, { id: 'queue', label: 'Queue' }],
      edges: [
        ...(initial.edges ?? []),
        { id: 'dispatch', source: 'worker', target: 'queue' }
      ]
    })
  }
  ready(engine: GraphEngine): void {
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
