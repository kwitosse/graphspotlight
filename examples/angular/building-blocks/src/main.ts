import '@angular/compiler'
import {
  Component,
  provideZonelessChangeDetection,
  signal
} from '@angular/core'
import { bootstrapApplication } from '@angular/platform-browser'
import {
  GraphComponent,
  GraphControlsComponent,
  GraphMinimapComponent,
  GraphPanelComponent,
  injectGraphEngine,
  type GraphPanelPosition
} from '@graphspotlight/angular'
import type { GraphId, RawGraph } from '@graphspotlight/core'
import type { GraphEngine } from '@graphspotlight/engine'
import { createTreeLayout } from '@graphspotlight/layouts'

const services: RawGraph = {
  nodes: [
    { id: 'web', label: 'Web' },
    { id: 'orders', label: 'Orders' },
    { id: 'payments', label: 'Payments' },
    { id: 'orders-db', label: 'Orders data' },
    { id: 'payments-db', label: 'Payments data' }
  ],
  edges: [
    { id: 'web-orders', source: 'web', target: 'orders' },
    { id: 'orders-payments', source: 'orders', target: 'payments' },
    { id: 'orders-data', source: 'orders', target: 'orders-db' },
    { id: 'payments-data', source: 'payments', target: 'payments-db' }
  ]
}

const groups: NonNullable<ReturnType<GraphComponent['groups']>> = [
  { id: 'shop', label: 'Shop', nodeIds: ['orders', 'payments'] },
  {
    id: 'data',
    label: 'Databases',
    parentId: 'shop',
    nodeIds: ['orders-db', 'payments-db']
  }
]

const reports: Record<string, string[]> = {
  Ada: ['Ben', 'Cleo'],
  Ben: ['Dana', 'Emil', 'Fay'],
  Cleo: ['Gus', 'Hana'],
  Emil: ['Ida', 'Jon']
}
const team: RawGraph = {
  nodes: ['Ada', ...Object.values(reports).flat()].map((name) => ({
    id: name,
    label: name
  })),
  edges: Object.entries(reports).flatMap(([lead, people]) =>
    people.map((name) => ({ id: name, source: lead, target: name }))
  )
}

const teams: NonNullable<ReturnType<GraphComponent['groups']>> = [
  { id: 'ben', label: "Ben's team", nodeIds: ['Dana', 'Emil', 'Fay'] },
  { id: 'cleo', label: "Cleo's team", nodeIds: ['Gus', 'Hana'] }
]

// Your own component inside the graph reaches the engine around it.
@Component({
  selector: 'center-button',
  standalone: true,
  template: '<button type="button" (click)="center()">Go to Web</button>'
})
class CenterButton {
  private readonly engine = injectGraphEngine()

  center(): void {
    const engine = this.engine()
    const web = engine?.store.getNode('web')
    if (web?.position)
      engine?.animateViewport({ center: web.position }, { durationMs: 200 })
  }
}

@Component({
  selector: 'example-app',
  standalone: true,
  imports: [
    CenterButton,
    GraphComponent,
    GraphControlsComponent,
    GraphMinimapComponent,
    GraphPanelComponent
  ],
  template: `
    <h1>Groups, controls and trees in Angular</h1>

    <h2>Groups, zoom buttons and a minimap</h2>
    <div class="graph">
      <graphspotlight-graph
        [graph]="services"
        [groups]="groups"
        [(collapsedGroupIds)]="closedGroups"
        ariaLabel="Grouped services"
      >
        <graphspotlight-panel><center-button /></graphspotlight-panel>
        <graphspotlight-controls />
        <graphspotlight-minimap label="Service overview" />
      </graphspotlight-graph>
    </div>
    <button type="button" (click)="closedGroups.set([])">
      Open all groups
    </button>
    <output aria-label="Closed groups">{{
      closedGroups().join(', ') || 'None'
    }}</output>

    <h2>Open and close a tree</h2>
    <div class="graph">
      <graphspotlight-graph
        [graph]="team"
        [createLayout]="createLayout"
        [fitToViewOnLayout]="fit"
        [collapsible]="true"
        [(collapsedNodeIds)]="closedTeams"
        ariaLabel="Org chart"
        (ready)="engine.set($event)"
      />
    </div>
    <!-- Outside the graph, the controls need its engine. -->
    <div class="outside">
      <graphspotlight-controls
        [engine]="engine()"
        [position]="corner"
        orientation="horizontal"
        [labels]="zoomLabels"
      />
    </div>
    <output aria-label="Closed teams">{{ closedTeams().join(', ') }}</output>

    <h2>Start closed, without buttons</h2>
    <div class="graph">
      <!-- The graph keeps track of what is closed. -->
      <graphspotlight-graph
        [graph]="team"
        [createLayout]="createWideLayout"
        [groups]="teams"
        [groupBackground]="teamBox"
        [defaultCollapsedGroupIds]="['cleo']"
        [collapsible]="true"
        [defaultCollapsedNodeIds]="['Emil']"
        [collapseControls]="false"
        [fitToViewOnLayout]="fit"
        ariaLabel="Fixed org chart"
        (ready)="fixed.set($event)"
      />
    </div>
    <div class="outside overview">
      <graphspotlight-minimap
        [engine]="fixed()"
        position="top-left"
        [width]="240"
        [height]="100"
        label="Fixed chart overview"
        [appearance]="minimapLook"
      />
    </div>
  `,
  styles: [
    '.graph { height: 26rem; border: 1px solid; }',
    '.outside { position: relative; height: 3.5rem; }',
    '.overview { height: 8rem; }'
  ]
})
class Example {
  readonly services = services
  readonly groups = groups
  readonly team = team
  readonly teams = teams
  readonly teamBox = { padding: 30, fill: '#0ea5e91f', stroke: '#0ea5e9' }
  readonly minimapLook = { nodeMode: 'graph' } as const
  readonly fixed = signal<GraphEngine | null>(null)
  readonly closedGroups = signal<readonly string[]>(['data'])
  readonly closedTeams = signal<readonly GraphId[]>(['Emil'])
  readonly engine = signal<GraphEngine | null>(null)
  readonly fit = { padding: 32, extent: 'rendered', maxZoom: 1.25 } as const
  readonly corner: GraphPanelPosition = 'top-right'
  readonly zoomLabels = { group: 'Zoom the org chart' }
  readonly createLayout = () => createTreeLayout({ nodeGap: 60, levelGap: 80 })
  readonly createWideLayout = () =>
    createTreeLayout({ nodeGap: 100, levelGap: 80 })
}

void bootstrapApplication(Example, {
  providers: [provideZonelessChangeDetection()]
})
