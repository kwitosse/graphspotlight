import { Component, signal } from '@angular/core'
import { GraphComponent } from '@graphspotlight/angular'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { describe, graph } from './graph'

@Component({
  selector: 'app-root',
  imports: [GraphComponent],
  template: `
    <!-- The graph needs a height. Without one it stays blank. -->
    <graphspotlight-graph
      style="height: 70vh"
      [graph]="graph"
      [layout]="layout"
      [fitToViewOnLayout]="fit"
      ariaLabel="Service map"
      (selectionChange)="details.set(describe($event.selectedNodeIds))"
    />
    <p aria-live="polite">{{ details() }}</p>
  `
})
export class App {
  readonly graph = graph
  readonly describe = describe
  // The layout runs again only when its options change.
  readonly layout = createHierarchicalLayout({ nodeSpacing: 100 })
  readonly fit = { padding: 32, extent: 'rendered' } as const
  readonly details = signal(describe([]))
}
