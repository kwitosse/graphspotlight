import '@angular/compiler'
import {
  Component,
  computed,
  provideZonelessChangeDetection,
  signal
} from '@angular/core'
import {
  connectNodes,
  createConnectionsQuestion,
  createConnectorsQuestion,
  createStarSearch,
  findPatternInSlices
} from '@graphspotlight/analytics'
import { bootstrapApplication } from '@angular/platform-browser'
import {
  getExpandMenuItems,
  getMergeMenuItems,
  getDownloadMenuItems,
  getSelectMenuItems,
  getGroupMenuItems,
  getHideMenuItems,
  GraphAnalysisComponent,
  GraphComponent,
  GraphContextMenuComponent,
  GraphControlsComponent,
  GraphLegendComponent,
  GraphDescriptionComponent,
  GraphDetailsComponent,
  GraphExpandComponent,
  GraphEventTimelineComponent,
  GraphFilterComponent,
  GraphGroupPickerComponent,
  GraphHiddenNoteComponent,
  GraphHistoryComponent,
  GraphLoadingComponent,
  GraphMergedEdgesComponent,
  GraphGridComponent,
  GraphMinimapComponent,
  GraphNeighborhoodComponent,
  GraphNotesComponent,
  GraphLayoutPickerComponent,
  GraphSavedViewsComponent,
  GraphPanelComponent,
  GraphChangesComponent,
  GraphPathFinderComponent,
  GraphEdgeContentComponent,
  GraphEdgeDirective,
  GraphEdgeLineComponent,
  GraphEdgeLineDirective,
  GraphPatternFinderComponent,
  GraphPopoverComponent,
  GraphResultListComponent,
  GraphSearchComponent,
  GraphStylePickerComponent,
  GraphTableComponent,
  GraphTimelineComponent,
  GraphToolbarComponent,
  injectGraphEngine,
  type GraphEdgeLineTemplateContext,
  type GraphEdgeTemplateContext,
  createGraphAnnotations,
  type ExplorationTarget,
  type GraphNodeDragLifecycleEvent,
  type GraphResultListRow,
  type GraphResultListState,
  type GraphAnalysisChange,
  type GraphContextMenuEvent,
  type GraphFilterRanges,
  type GraphGroupField,
  type GraphGroupingChoice,
  type GraphHiddenItems,
  type GraphHistoryState,
  type GraphLegendItem,
  type GraphLegendScale,
  type GraphLegendSection,
  type GraphPanelPosition,
  type GraphLayoutChoice,
  type GraphLayoutName,
  type GraphNamedView,
  type GraphNeighborRequest,
  type GraphNeighbors,
  type GraphChangeSet,
  type GraphPathFinderChange,
  type GraphPatternFinderChange,
  type GraphStyleField,
  type GraphSummary,
  type GraphEngine
} from '@graphspotlight/angular'
import type {
  GraphEdge,
  GraphId,
  GraphNode,
  RawGraph
} from '@graphspotlight/core'
import type {
  GraphFilterFacet,
  GraphItem,
  GraphMenuEntry,
  GraphMenuTarget,
  GraphMergedEdge,
  GraphStyleRules
} from '@graphspotlight/engine'
import type {
  HoverTarget,
  SelectionStateInput
} from '@graphspotlight/interactions'
import {
  createCircularLayout,
  createTreeLayout,
  type CustomGraphLayout
} from '@graphspotlight/layouts'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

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

const registry = createGraphAnnotations({
  version: 1,
  annotations: [
    {
      id: 'slow',
      text: 'Slow since Monday',
      anchor: { type: 'node', id: 'orders' },
      screenOffset: { x: 0, y: -60 },
      type: 'risk',
      author: 'Mira',
      createdAt: 1800000000000
    },
    {
      id: 'paid',
      text: 'Paid twice',
      anchor: { type: 'node', id: 'payments' },
      state: 'done',
      collapsed: true
    }
  ]
})

/** How the services were, before Mail went and the payments got their data. */
const earlier: RawGraph = {
  nodes: [
    { id: 'web', label: 'Web' },
    { id: 'orders', label: 'Shop' },
    { id: 'payments', label: 'Payments' },
    { id: 'orders-db', label: 'Orders data' },
    { id: 'mail', label: 'Mail' }
  ],
  edges: [
    { id: 'web-orders', source: 'web', target: 'orders' },
    { id: 'orders-payments', source: 'orders', target: 'payments' },
    { id: 'orders-data', source: 'orders', target: 'orders-db' },
    { id: 'orders-mail', source: 'orders', target: 'mail' }
  ]
}
const countChanges = (changes: GraphChangeSet | null) =>
  changes
    ? `${changes.addedNodeIds.length} new, ${changes.removedNodeIds.length} removed, ${changes.changedNodeIds.length} changed`
    : 'None'

interface Owned {
  team: string
}
const owned: RawGraph<Owned> = {
  nodes: [
    { id: 'web', label: 'Web', data: { team: 'Shop' } },
    { id: 'orders', label: 'Orders', data: { team: 'Shop' } },
    { id: 'payments', label: 'Payments', data: { team: 'Finance' } },
    { id: 'ledger', label: 'Ledger', data: { team: 'Finance' } }
  ],
  edges: [
    { id: 'web-orders', source: 'web', target: 'orders', directed: true },
    {
      id: 'orders-payments',
      source: 'orders',
      target: 'payments',
      directed: true
    },
    {
      id: 'payments-ledger',
      source: 'payments',
      target: 'ledger',
      directed: true
    }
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

const history: RawGraph = {
  nodes: [
    { id: 'site', label: 'Website', data: { year: 2019 } },
    { id: 'search', label: 'Search', data: { year: 2021 } },
    { id: 'chat', label: 'Chat', data: { year: 2024 } }
  ],
  edges: [
    { id: 'site-search', source: 'site', target: 'search' },
    { id: 'site-chat', source: 'site', target: 'chat' }
  ]
}

const orders: RawGraph = {
  nodes: [
    { id: 'shop', label: 'Shop' },
    { id: 'orders', label: 'Orders' },
    { id: 'stock', label: 'Stock' }
  ],
  edges: [
    { id: 'buy', source: 'shop', target: 'orders' },
    { id: 'reserve', source: 'orders', target: 'stock' }
  ]
}
const withMail: RawGraph = {
  nodes: [...orders.nodes, { id: 'mail', label: 'Mail' }],
  edges: [
    ...(orders.edges ?? []),
    { id: 'confirm', source: 'stock', target: 'mail' }
  ]
}

// The colors of the graph and its legend. Scales of the renderer package fit too.
const colors: GraphLegendScale = {
  legend: [
    { kind: 'value', input: 'app', output: '#2563eb' },
    { kind: 'value', input: 'service', output: '#d97706' },
    { kind: 'missing', input: null, output: '#64748b' }
  ]
}
const colorOf = (kind?: string) =>
  String(colors.legend.find(({ input }) => input === (kind ?? null))?.output)
const network: RawGraph = {
  nodes: [
    { id: 'web', label: 'Web', data: { kind: 'app' } },
    { id: 'search', label: 'Search', data: { kind: 'service' } },
    { id: 'chat', label: 'Chat', data: { kind: 'service' } },
    { id: 'mail', label: 'Mail' }
  ],
  edges: [
    { id: 'web-search', source: 'web', target: 'search' },
    { id: 'web-chat', source: 'web', target: 'chat' },
    { id: 'chat-mail', source: 'chat', target: 'mail', label: 'planned' }
  ]
}
const networkStyles: GraphStyleRules<{ kind: string }> = {
  nodes: [
    {
      id: 'kind',
      appearance: ({ data }) => ({ node: { fill: colorOf(data?.kind) } })
    }
  ],
  edges: [
    {
      id: 'planned',
      when: ({ label }) => label === 'planned',
      appearance: { edge: { strokeDash: [6, 4] } }
    }
  ]
}
const planned: GraphLegendItem = {
  label: 'Planned',
  color: '#64748b',
  size: 2,
  dashed: true,
  edge: (edge) => edge.label === 'planned'
}
const web: GraphLegendItem = { label: 'Start', node: ({ id }) => id === 'web' }
const kinds: Record<string, string> = { app: 'App', service: 'Service' }
const kindSection: GraphLegendSection<{ kind: string }> = {
  title: 'Kind',
  scale: colors,
  nodeValue: (node) => node.data?.kind,
  format: (kind) => (kind === null ? 'Unknown' : kinds[kind]!),
  items: [web]
}
const lineSection: GraphLegendSection = {
  title: 'Lines',
  scale: { legend: [{ kind: 'value', input: 'used', output: '#94a3b8' }] },
  edgeValue: (edge) => (edge.label === 'planned' ? undefined : 'used'),
  format: () => 'In use',
  items: [planned]
}
type Sections = ReturnType<GraphLegendComponent['sections']>
const legendSections: Sections = [kindSection, lineSection]

// Your own component inside the graph reaches the engine around it.
/** A layout of the app: everything in one line. */
const placeInLine: CustomGraphLayout = {
  name: 'line',
  run: ({ nodes }) => ({
    positions: nodes.map(({ id, key }, index) => ({
      id,
      key,
      position: { x: index * 120, y: 0 }
    }))
  })
}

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

interface Machine {
  readonly hall: string
  readonly load: number
}
/** Invented machines with their load in percent. */
const machines: RawGraph<Machine> = {
  nodes: [
    { id: 'press', label: 'Press', data: { hall: 'A', load: 20 } },
    { id: 'saw', label: 'Saw', data: { hall: 'A', load: 45 } },
    { id: 'drill', label: 'Drill', data: { hall: 'B', load: 70 } },
    { id: 'oven', label: 'Oven', data: { hall: 'B', load: 95 } }
  ],
  edges: [
    { id: 'press-saw', source: 'press', target: 'saw' },
    { id: 'saw-drill', source: 'saw', target: 'drill' },
    { id: 'drill-oven', source: 'drill', target: 'oven' }
  ]
}
const leaderRows = Object.entries(reports).map(
  ([id, people]): GraphResultListRow => ({
    key: id,
    target: { type: 'node', nodeId: id },
    label: id,
    description: `Leads ${people.length} people`,
    available: true,
    unavailableReason: null
  })
)
const leaders: GraphResultListState = {
  status: 'ready',
  message: `${leaderRows.length} people lead a team`,
  rows: leaderRows
}

const machineFields: GraphStyleField<Machine>[] = [
  { label: 'Load', nodeValue: ({ data }) => data?.load },
  { label: 'Hall', nodeValue: ({ data }) => data?.hall }
]
const machineFacets: GraphFilterFacet<Machine>[] = [
  { label: 'Load', range: true, nodeValue: ({ data }) => data?.load }
]

/** What `let-edge` is, and the template that a component of your own can pass on. */
type EdgeOfButton = GraphEdgeTemplateContext['$implicit']
export type EdgeTemplate = GraphEdgeDirective['template']
export const isEdgeContext = GraphEdgeDirective.ngTemplateContextGuard
export type LineItem = GraphEdgeLineTemplateContext['$implicit']
export type LineTemplate = GraphEdgeLineDirective['template']
export const isLineContext = GraphEdgeLineDirective.ngTemplateContextGuard

@Component({
  selector: 'example-app',
  standalone: true,
  imports: [
    CenterButton,
    GraphAnalysisComponent,
    GraphNotesComponent,
    GraphResultListComponent,
    GraphLayoutPickerComponent,
    GraphSavedViewsComponent,
    GraphComponent,
    GraphContextMenuComponent,
    GraphControlsComponent,
    GraphLegendComponent,
    GraphDescriptionComponent,
    GraphDetailsComponent,
    GraphExpandComponent,
    GraphEventTimelineComponent,
    GraphFilterComponent,
    GraphGroupPickerComponent,
    GraphHiddenNoteComponent,
    GraphHistoryComponent,
    GraphLoadingComponent,
    GraphMergedEdgesComponent,
    GraphGridComponent,
    GraphMinimapComponent,
    GraphNeighborhoodComponent,
    GraphPanelComponent,
    GraphChangesComponent,
    GraphPathFinderComponent,
    GraphEdgeContentComponent,
    GraphEdgeDirective,
    GraphEdgeLineComponent,
    GraphEdgeLineDirective,
    GraphPatternFinderComponent,
    GraphPopoverComponent,
    GraphSearchComponent,
    GraphStylePickerComponent,
    GraphTableComponent,
    GraphTimelineComponent,
    GraphToolbarComponent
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
        <graphspotlight-controls [showMove]="true" [showFullScreen]="true" />
        <graphspotlight-grid [size]="24" />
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

    <h2>Show how a graph grew</h2>
    <div class="graph">
      <graphspotlight-graph [graph]="history" ariaLabel="Services over time">
        <graphspotlight-timeline
          [nodeTime]="yearOf"
          (timeChange)="year.set($event)"
        />
      </graphspotlight-graph>
    </div>
    <output aria-label="Shown year">{{ year() }}</output>

    <h2>Explain colors and lines</h2>
    <div class="graph">
      <graphspotlight-graph
        [graph]="network"
        [styleRules]="networkStyles"
        ariaLabel="Services by kind"
      >
        <graphspotlight-legend [sections]="legendSections" />
      </graphspotlight-graph>
    </div>
    <h2>Select a period</h2>
    <div class="graph">
      <graphspotlight-graph
        [graph]="history"
        ariaLabel="Services that started in a period"
      >
        <graphspotlight-timeline
          #period
          [nodeTime]="yearOf"
          [labels]="{ group: 'Period' }"
          [selectSpan]="ranged"
          [defaultSpan]="firstPeriod"
          [compareSelection]="compared"
          (spanChange)="years.set($event)"
        />
      </graphspotlight-graph>
    </div>
    <button type="button" (click)="moveOn(period)">One year later</button>
    <output aria-label="Shown period">{{ years().join(' to ') }}</output>

    <h2>Find, filter and inspect</h2>
    <div class="graph">
      <graphspotlight-graph
        [graph]="owned"
        ariaLabel="Services and their teams"
      >
        <graphspotlight-search #search />
        <graphspotlight-filter #filter [facets]="facets" />
        <graphspotlight-details
          [fields]="false"
          (itemChange)="shown.set($event)"
        >
          {{ advice() }}
        </graphspotlight-details>
        <graphspotlight-context-menu #actions [items]="menu" />
        <graphspotlight-neighborhood
          [nodeId]="onlyPayments() ? 'payments' : null"
          [steps]="2"
          direction="in"
        />
      </graphspotlight-graph>
    </div>
    <!-- Your own buttons can use the controls too. -->
    <button type="button" (click)="search.focus()">Find a service</button>
    <button
      #more
      type="button"
      (click)="actions.open({ type: 'node', id: 'payments' }, more)"
    >
      Actions for payments
    </button>
    <button type="button" (click)="filter.setHidden({ Team: ['Shop'] })">
      Only finance
    </button>
    <button type="button" (click)="onlyPayments.set(!onlyPayments())">
      Only what leads to payments
    </button>
    <output aria-label="Chosen entry">{{ chosen() }}</output>

    <h2>Narrow down and color by data</h2>
    <div class="graph">
      <graphspotlight-graph [graph]="machines" ariaLabel="Machines">
        <graphspotlight-style-picker
          #picker
          [fields]="machineFields"
          [connections]="true"
          defaultColorBy="Load"
          (choiceChange)="change.set('Color: ' + $event.colorBy)"
        />
        <graphspotlight-filter
          #loadFilter
          position="top-left"
          [facets]="machineFacets"
          [hideUnconnected]="true"
          (rangesChange)="reportLoad($event)"
        />
        <graphspotlight-context-menu
          [items]="hideMenu"
          (openChange)="change.set($event ? 'Menu open' : 'Menu closed')"
        >
          <ng-template let-target let-close="close">
            @if (target.type === 'node') {
              <button type="button" (click)="close()">
                Keep {{ target.node.label }}
              </button>
            }
          </ng-template>
        </graphspotlight-context-menu>
        <graphspotlight-hidden-note
          (hiddenItemsChange)="reportHidden($event)"
        />
      </graphspotlight-graph>
    </div>
    <button type="button" (click)="toggleBusy(loadFilter)">
      Busy machines only
    </button>
    <button type="button" (click)="toggleColor(picker)">
      Color by hall or load
    </button>
    <output aria-label="Last change">{{ change() }}</output>

    <h2>Group by data</h2>
    <div class="graph">
      <graphspotlight-graph [graph]="machines" ariaLabel="Halls">
        <graphspotlight-group-picker
          #hall
          position="top-left"
          [fields]="hallFields"
          [defaultGrouping]="{ groupBy: ['Hall'] }"
          [labels]="{ group: 'Halls and load' }"
          (groupingChange)="reportGroups($event)"
        />
        <graphspotlight-context-menu [items]="groupMenu" />
      </graphspotlight-graph>
    </div>
    <button type="button" (click)="toggleHall(hall)">
      Group by hall or load
    </button>
    <output aria-label="Grouped by">{{ grouped() }}</output>

    <h2>Show a popover at a node</h2>
    <div class="graph">
      <graphspotlight-graph [graph]="owned" ariaLabel="Services with a popover">
        <graphspotlight-loading [delayMs]="200" [labels]="waiting" />
        <!-- With undefined it belongs to the selected node or edge. -->
        <graphspotlight-popover
          [nodeId]="tour()"
          side="right"
          [fields]="false"
          [labels]="{ close: 'Close popover' }"
          (closed)="tour.set(undefined)"
          (itemChange)="pointed.set($event)"
        >
          {{ owner() }}
        </graphspotlight-popover>
      </graphspotlight-graph>
    </div>
    <button type="button" (click)="tour.set('ledger')">
      Point at the ledger
    </button>
    <output aria-label="Popover at">{{ pointedName() }}</output>

    <h2>Show a toolbar at the selection</h2>
    <div class="graph">
      <graphspotlight-graph [graph]="owned" ariaLabel="Services with a toolbar">
        <!-- With undefined it belongs to everything that is selected. -->
        <graphspotlight-toolbar
          side="bottom"
          [items]="buttons"
          [nodeIds]="marked()"
          [edgeIds]="marked()?.length ? ['orders-payments'] : undefined"
          [labels]="{ toolbar: changeText }"
          (itemsChange)="reportItems($event)"
        >
          @if (held().length > 1) {
            <span>{{ held().length }} services</span>
          }
        </graphspotlight-toolbar>
      </graphspotlight-graph>
    </div>
    <button type="button" (click)="marked.set(['orders', 'ledger'])">
      Mark two services
    </button>
    <output aria-label="Toolbar says">{{ said() }}</output>
    <h2>Draw own edges with buttons on them</h2>
    <div class="graph">
      <graphspotlight-graph
        [graph]="remaining()"
        ariaLabel="Services with buttons on calls"
      >
        <graphspotlight-edge-line>
          <ng-template graphspotlightEdgeLine let-edge>
            <svg:path
              [attr.d]="edge.path"
              fill="none"
              [attr.stroke]="edge.hovered ? '#b91c1c' : '#0f766e'"
              stroke-width="5"
              stroke-dasharray="10 5"
            />
          </ng-template>
        </graphspotlight-edge-line>
        <graphspotlight-edge-content>
          <ng-template graphspotlightEdge let-edge>
            <button
              type="button"
              [attr.aria-label]="
                'Remove ' + edge.sourceId + ' to ' + edge.targetId
              "
              (click)="remove(edge)"
            >
              ×
            </button>
          </ng-template>
        </graphspotlight-edge-content>
      </graphspotlight-graph>
    </div>
    <output aria-label="Removed calls">{{ removed().join(', ') }}</output>

    <h2>See what changed</h2>
    <div class="graph">
      <graphspotlight-graph
        [graph]="services"
        ariaLabel="Services with changes"
      >
        <graphspotlight-changes
          #changes
          [before]="earlier"
          [openGroups]="true"
          defaultVersion="both"
          defaultUnchanged="show"
          [defaultOpen]="true"
          [fields]="noFields"
          [labels]="{ title: 'Since last year' }"
          (changesChange)="found.set(countChanges($event))"
        />
      </graphspotlight-graph>
    </div>
    <button type="button" (click)="changes.next()">Next of the changes</button>
    <button type="button" (click)="changes.previous()">One change back</button>
    <button type="button" (click)="changes.setVersion('before')">
      How it was last year
    </button>
    <output aria-label="Changes found">{{ found() }}</output>

    <h2>Find the way and go back</h2>
    <div class="graph">
      <graphspotlight-graph
        [graph]="services"
        [groups]="groups"
        [defaultCollapsedGroupIds]="['data']"
        [description]="{ text: inShort }"
        ariaLabel="Connected services"
        (ready)="connected.set($event)"
      >
        <graphspotlight-path-finder
          #finder
          [openGroups]="true"
          [connect]="connectNodes"
          [labels]="{ title: 'How are they connected?' }"
          (pathChange)="reportPath($event)"
        />
        <graphspotlight-history #past (historyChange)="reportStep($event)" />
        <graphspotlight-neighborhood
          [nodeId]="focused()"
          (focusChange)="focused.set($event.nodeId)"
        />
      </graphspotlight-graph>
    </div>
    <!-- The description can also stand below the graph. -->
    <graphspotlight-description [engine]="connected()" [text]="inShort" />
    <div class="graph table">
      <graphspotlight-table
        [engine]="connected()"
        [openGroups]="true"
        defaultItems="edges"
        [defaultSort]="{ column: 'to' }"
        [zoom]="1.2"
        fileName="calls.csv"
        [labels]="{ nodes: 'Services', edges: 'Calls' }"
      />
    </div>
    <div class="graph table">
      <graphspotlight-event-timeline
        #events
        [engine]="connected()"
        [edgeTime]="calledAt"
        [groupBy]="false"
        defaultSort="name"
        [defaultPinned]="['payments']"
        [labels]="{
          timeline: 'When it was called',
          events: 'Moments',
          showAll: 'Every call'
        }"
        (rangeChange)="seen.set($event)"
        (pinnedChange)="onTop.set($event)"
      />
    </div>
    <button type="button" (click)="switchView(events)">
      Whole time or first morning
    </button>
    <output aria-label="Time in sight">{{ inSight() }}</output>
    <button
      type="button"
      (click)="finder.open({ sourceId: 'web', targetId: 'payments-db' })"
    >
      From the web to the payments data
    </button>
    <button
      type="button"
      (click)="
        finder.open({
          sourceId: 'web',
          targetId: 'orders-db',
          moreIds: ['payments-db']
        })
      "
    >
      From the web to both databases
    </button>
    <button type="button" (click)="finder.close()">Close the path</button>
    <button type="button" (click)="focused.set('web')">
      Only around the web
    </button>
    <button type="button" (click)="past.back() || past.forward()">
      Back, or forward again
    </button>
    <button type="button" (click)="reload(past)">
      Save and load the steps
    </button>
    <output aria-label="Path">{{ path() }}</output>
    <output aria-label="Current step">{{ step() }}</output>

    <h2>Keep notes</h2>
    <div class="graph">
      <graphspotlight-graph [graph]="services" ariaLabel="Services with notes">
        <graphspotlight-notes
          #notes
          [notes]="registry"
          [types]="noteTypes"
          author="Ana"
          [defaultOpen]="true"
          defaultSort="type"
          [openGroups]="true"
          [formatTime]="writtenIn"
          [labels]="{ title: 'Team notes' }"
        />
      </graphspotlight-graph>
    </div>
    <button type="button" (click)="goToFirst(notes)">
      Go to the first note
    </button>
    <button type="button" (click)="writeAboutShop(notes)">
      Write about the shop
    </button>
    <output aria-label="Notes">{{ noted() }}</output>

    <h2>Choose the layout</h2>
    <div class="graph">
      <graphspotlight-graph
        [graph]="services"
        ariaLabel="Services with layouts"
      >
        <graphspotlight-layout-picker
          #layouts
          [layouts]="fromThree"
          [layoutOptions]="{ animate: false, fitToView: true }"
          defaultChoice="rings"
          [defaultOpen]="true"
          [labels]="{ title: 'Team layout' }"
          (choiceChange)="chosenLayout.set($event ?? 'original')"
        />
      </graphspotlight-graph>
    </div>
    <button type="button" (click)="lineOnOrOff(layouts)">Line on or off</button>
    <output aria-label="Chosen layout">{{ chosenLayout() }}</output>

    <h2>Save views</h2>
    <div class="graph">
      <graphspotlight-graph [graph]="services" ariaLabel="Services with views">
        <graphspotlight-saved-views
          #views
          [defaultOpen]="true"
          [labels]="{ title: 'Team views' }"
          (viewsChange)="saved.set(namesOf($event))"
        />
      </graphspotlight-graph>
    </div>
    <button type="button" (click)="views.save('Morning')">
      Save the morning
    </button>
    <button type="button" (click)="openFirst(views)">
      Open the first view
    </button>
    <button type="button" (click)="keepSmall(views)">
      Keep the first view
    </button>
    <output aria-label="Saved views">{{ saved() }}</output>

    <h2>Ask about the graph</h2>
    <div class="graph">
      <graphspotlight-graph [graph]="team" ariaLabel="Teams with questions">
        <graphspotlight-analysis
          #analysis
          [questions]="questions"
          defaultQuestion="connectors"
          [zoom]="1.2"
          [labels]="{ group: 'Ask about the teams' }"
          (answerChange)="reportAnswer($event)"
        />
      </graphspotlight-graph>
    </div>
    <button type="button" (click)="mostPeople(analysis)">
      Most people, or no question
    </button>
    <output aria-label="Answer">{{ answer() }}</output>

    <h2>Find more places like this</h2>
    <div class="graph">
      <graphspotlight-graph [graph]="team" ariaLabel="Teams to compare">
        <graphspotlight-pattern-finder
          #patterns
          [find]="find"
          [shapes]="shapes"
          [labels]="{ title: 'Find teams' }"
          (matchChange)="reportPlaces($event)"
        />
      </graphspotlight-graph>
    </div>
    <button
      type="button"
      (click)="
        patterns.open({
          nodeIds: ['Cleo', 'Gus', 'Hana'],
          edgeIds: ['Gus', 'Hana']
        })
      "
    >
      Who also leads two people?
    </button>
    <button type="button" (click)="patterns.close()">Close the search</button>
    <output aria-label="Places">{{ places() }}</output>

    <h2>Live data, clicks and menus</h2>
    <div class="graph">
      <!-- New data keeps every position. The app hears about each action. -->
      <graphspotlight-graph
        [graph]="live()"
        invalidEdges="skip"
        (edgesSkipped)="action.set('Left out ' + $event.length + ' edges')"
        [graphUpdatePolicy]="updatePolicy"
        [makeRoom]="true"
        [overview]="false"
        [(pinnedNodeIds)]="pinned"
        [pinOnDrag]="true"
        [rerouteOnDrag]="true"
        [layout]="ring"
        [rendererFactory]="createRenderer"
        [defaultSelection]="startSelection"
        [selection]="selection()"
        (selectionChange)="selection.set($event)"
        [defaultViewport]="startCamera"
        [viewport]="camera()"
        [highlight]="highlight"
        [theme]="theme"
        [interactionStyles]="selectionLook"
        [interactionStyleMode]="styleMode"
        ariaLabel="Live orders"
        (nodeClick)="action.set('Clicked ' + $event.nodeId)"
        (edgeClick)="action.set('Clicked connection ' + $event.edgeId)"
        (canvasClick)="action.set('Clicked the background')"
        (hoverChange)="hover($event)"
        (nodeDragStart)="action.set('Picked up ' + $event.nodeId)"
        (nodeDrag)="action.set('Dragging ' + $event.nodeId)"
        (nodeDragEnd)="action.set('Dropped ' + $event.nodeId)"
        (contextMenu)="openMenu($event)"
      />
    </div>
    <button type="button" (click)="addMail()">Add mail</button>
    <button type="button" (click)="selectOrders()">Select orders</button>
    <button type="button" (click)="lookCloser()">Look closer</button>
    <output aria-label="Last action">{{ action() }}</output>

    <h2>Results in a list, and a click that hides a team</h2>
    <graphspotlight-result-list
      [state]="leaders"
      label="People with a team"
      (activate)="choose($event)"
    />
    <div class="graph">
      <!-- The focus stays in the list, and nobody else moves. -->
      <graphspotlight-graph
        [graph]="team"
        [createLayout]="createLayout"
        [fitToViewOnLayout]="fit"
        [collapsible]="true"
        [collapseOnClick]="true"
        [rearrangeOnCollapse]="false"
        [focusOnPointerDown]="false"
        [interactive]="{ doubleClickZoom: 1.5 }"
        [(selection)]="chosenPeople"
        ariaLabel="Team to click"
        (nodeDragLifecycle)="describeDrag($event)"
        (panCancel)="gesture.set('Move of the view stopped: ' + $event)"
        (doubleClickZoomLifecycle)="gesture.set('Zoom ' + $event.phase)"
      />
    </div>
    <output aria-label="Chosen people">{{
      chosenPeople().selectedNodeIds?.join(', ') || 'None'
    }}</output>
    <output aria-label="Last gesture">{{ gesture() }}</output>

    <h2>Open the neighbors of a node</h2>
    <div class="graph">
      <graphspotlight-graph [graph]="growingTeam" ariaLabel="Growing team">
        <graphspotlight-expand
          #expand
          [load]="loadPeople"
          [neighborCount]="countPeople"
          [pageSize]="4"
          buttons="all"
          [labels]="{ show: 'Show the people' }"
          (openedChange)="opened.set($event.join(', ') || 'None')"
        />
        <graphspotlight-context-menu [items]="expandMenu" />
      </graphspotlight-graph>
    </div>
    <button type="button" (click)="showPeople(expand)">Show people</button>
    <button type="button" (click)="hidePeople(expand)">Hide people</button>
    <output aria-label="Opened nodes">{{ opened() }}</output>

    <h2>Several edges as one line</h2>
    <div class="graph">
      <graphspotlight-graph
        [graph]="payments"
        ariaLabel="Payments between accounts"
      >
        <graphspotlight-merged-edges
          #lines
          [label]="countPayments"
          [data]="describePayments"
          (openedChange)="openedLines.set($event.length)"
        />
        <graphspotlight-context-menu [items]="mergeMenu" />
      </graphspotlight-graph>
    </div>
    <button type="button" (click)="lines.open('pay-1')">
      Show each payment
    </button>
    <button type="button" (click)="lines.close()">Merge payments</button>
    <output aria-label="Opened lines">{{ openedLines() }}</output>
  `,
  styles: [
    '.graph { height: 26rem; border: 1px solid; }',
    '.table { height: 16rem; }',
    '.outside { position: relative; height: 3.5rem; }',
    '.overview { height: 8rem; }'
  ]
})
class Example {
  readonly leaders = leaders
  readonly chosenPeople = signal<SelectionStateInput>({})
  readonly gesture = signal('None')
  /** The list reports the pressed row. What happens next is up to the app. */
  choose(target: ExplorationTarget): void {
    if (target.type === 'node')
      this.chosenPeople.set({ selectedNodeIds: [target.nodeId] })
  }
  describeDrag(event: GraphNodeDragLifecycleEvent): void {
    const drag = `Drag of ${event.nodeId}`
    switch (event.phase) {
      case 'started':
        return this.gesture.set(`${drag} ${event.phase}`)
      case 'completed':
        return this.gesture.set(`${drag} ${event.phase}`)
      case 'cancelled':
        return this.gesture.set(`${drag} ${event.phase}: ${event.reason}`)
    }
  }

  /** Three edges that share one line until someone opens it. */
  readonly payments = {
    nodes: [
      { id: 'ada', label: 'Ada' },
      { id: 'ben', label: 'Ben' }
    ],
    edges: [1, 2, 3].map((id) => ({
      id: `pay-${id}`,
      source: 'ada',
      target: 'ben'
    }))
  }
  readonly openedLines = signal(0)
  readonly countPayments = ({ edges }: GraphMergedEdge) =>
    `${edges.length} payments`
  readonly describePayments = ({ id, isOpen }: GraphMergedEdge) => ({
    line: id,
    open: isOpen
  })
  readonly mergeMenu = (target: GraphMenuTarget, engine: GraphEngine) => [
    ...getMergeMenuItems(engine, target),
    ...getSelectMenuItems(engine, target),
    ...getDownloadMenuItems(engine, target, { fileName: 'payments' })
  ]
  /** Every team has six people. Four of them come first, the others later. */
  readonly growingTeam = { nodes: [{ id: 'team', label: 'Team' }], edges: [] }
  readonly opened = signal('None')
  readonly loadPeople = ({
    node,
    next
  }: GraphNeighborRequest): GraphNeighbors => {
    const ids = (next ? [5, 6] : [1, 2, 3, 4]).map(
      (place) => `${node.id}-${place}`
    )
    return {
      nodes: ids.map((id) => ({ id, label: `Person ${id.slice(5)}` })),
      edges: ids.map((id) => ({ id: `to ${id}`, source: node.id, target: id })),
      ...(!next && { next: 'more', remaining: 2 })
    }
  }
  readonly countPeople = ({ id }: { readonly id: GraphId }) =>
    id === 'team' ? 6 : 0
  readonly expandMenu = (target: GraphMenuTarget, engine: GraphEngine) =>
    getExpandMenuItems(engine, target)
  showPeople(expand: GraphExpandComponent): void {
    expand.open('team')
  }
  hidePeople(expand: GraphExpandComponent): void {
    for (const id of expand.getOpened()) expand.close(id)
  }

  readonly connected = signal<GraphEngine | null>(null)
  readonly focused = signal<GraphId | null>(null)
  readonly path = signal('None')
  readonly step = signal('Start')
  readonly inShort = ({ nodeCount, edgeCount }: GraphSummary) =>
    `${nodeCount} services with ${edgeCount} calls`

  readonly connectNodes = connectNodes

  readonly registry = registry
  readonly noteTypes = [{ id: 'risk', name: 'Risk', color: '#b91c1c' }]
  readonly writtenIn = (time: number) => String(new Date(time).getUTCFullYear())
  readonly noted = signal(2)
  readonly chosenLayout = signal('rings')
  readonly fromThree: readonly (GraphLayoutName | GraphLayoutChoice)[] = [
    'top-down',
    'rings',
    { id: 'line', label: 'Line', layout: placeInLine }
  ]
  readonly lineOnOrOff = (layouts: GraphLayoutPickerComponent) =>
    void layouts.setChoice(layouts.getChoice() === 'line' ? null : 'line')
  readonly saved = signal('None')
  readonly namesOf = (views: readonly GraphNamedView[]) =>
    views.map(({ name }) => name).join(', ')
  readonly openFirst = (views: GraphSavedViewsComponent) => {
    const [first] = views.getViews()
    if (first) views.open(first.id)
  }
  /** Without the places, a view is smaller. */
  readonly keepSmall = (views: GraphSavedViewsComponent) =>
    views.setViews(
      views
        .getViews()
        .slice(0, 1)
        .map((saved) => ({ ...saved, view: { ...saved.view, nodes: [] } }))
    )
  readonly goToFirst = (notes: GraphNotesComponent) => notes.goTo('slow')
  readonly writeAboutShop = (notes: GraphNotesComponent) =>
    notes.add({ type: 'node', id: 'web' })
  readonly stopCounting = registry.subscribe(({ annotations }) =>
    this.noted.set(annotations.length)
  )

  readonly earlier = earlier
  readonly countChanges = countChanges
  readonly noFields = () => null
  readonly found = signal('None')
  /** Two calls right after each other, and one a day later. */
  readonly calledAt = ({ id }: GraphEdge) =>
    ({
      'web-orders': Date.UTC(2026, 2, 2, 9),
      'orders-payments': Date.UTC(2026, 2, 2, 9, 1),
      'orders-data': Date.UTC(2026, 2, 3, 9)
    })[String(id)]
  readonly firstMorning = [
    Date.UTC(2026, 2, 2, 8, 45),
    Date.UTC(2026, 2, 2, 9, 30)
  ] as const
  switchView(events: GraphEventTimelineComponent): void {
    const [, end] = events.getRange() ?? [0, 0]
    if (end > this.firstMorning[1]) events.setRange(this.firstMorning)
    else events.showAll()
  }
  readonly seen = signal<readonly number[]>([])
  readonly onTop = signal<readonly GraphId[]>([])
  readonly inSight = computed(
    () =>
      `${this.seen()
        .map((time) => new Date(time).toISOString().slice(0, 10))
        .join(' to ')}, pinned: ${this.onTop().join()}`
  )

  reportPath({ path, connection }: GraphPathFinderChange): void {
    this.path.set((path ?? connection)?.nodeIds.join(' > ') ?? 'None')
  }
  reportStep({ steps, current }: GraphHistoryState): void {
    this.step.set(steps[current]?.name ?? 'Start')
  }
  /** Takes the steps along, as an app does that stores them. */
  reload(history: GraphHistoryComponent): void {
    const saved = history.getState()
    history.clear()
    if (!saved) return
    history.setState(saved)
    history.goTo(saved.current)
  }

  readonly questions = [
    createConnectorsQuestion({ question: 'Who connects the teams?' }),
    createConnectionsQuestion({ question: 'Who works with the most people?' })
  ]
  readonly answer = signal('None')
  reportAnswer({ answer }: GraphAnalysisChange): void {
    this.answer.set(answer?.meaning ?? 'None')
  }
  readonly find = findPatternInSlices
  readonly shapes = [createStarSearch({ minLeaves: 2, label: 'Teams' })]
  readonly places = signal('None')
  reportPlaces(change: GraphPatternFinderChange | null): void {
    this.places.set(change ? `${change.matches.length} places` : 'None')
  }
  mostPeople(analysis: GraphAnalysisComponent): void {
    const isAsked = analysis.getQuestion() === 'connections'
    analysis.ask(isAsked ? null : 'connections')
  }

  readonly machines = machines
  readonly machineFields = machineFields
  readonly machineFacets = machineFacets
  readonly change = signal('None')
  readonly hideMenu = (target: GraphMenuTarget, engine: GraphEngine) =>
    getHideMenuItems(engine, target)

  reportLoad({ Load }: GraphFilterRanges): void {
    this.change.set(Load ? `Load from ${Load[0]}` : 'Every load')
  }
  reportHidden({ nodeIds }: GraphHiddenItems): void {
    this.change.set(`Hidden: ${nodeIds.join(', ') || 'None'}`)
  }
  toggleBusy(filter: GraphFilterComponent): void {
    const isLimited = filter.getRanges()['Load'] !== undefined
    filter.setRanges(isLimited ? {} : { Load: [50, null] })
  }
  toggleColor(picker: GraphStylePickerComponent): void {
    const isLoad = picker.getChoice().colorBy === 'Load'
    picker.setChoice({ colorBy: isLoad ? 'Hall' : 'Load' })
  }

  readonly hallFields: GraphGroupField<Machine>[] = [
    { label: 'Hall', nodeValue: ({ data }) => data?.hall },
    {
      id: 'load',
      label: 'Load',
      nodeValue: ({ data }) => ((data?.load ?? 0) < 50 ? 'low' : 'high'),
      formatValue: (value) => `Load ${value}`
    }
  ]
  readonly grouped = signal('None')
  readonly groupMenu = (target: GraphMenuTarget, engine: GraphEngine) =>
    getGroupMenuItems(engine, target)

  reportGroups({ groupBy }: GraphGroupingChoice): void {
    this.grouped.set(groupBy.join(', ') || 'None')
  }
  toggleHall(picker: GraphGroupPickerComponent): void {
    const [first] = picker.getGrouping().groupBy
    picker.setGrouping({ groupBy: first === 'load' ? ['Hall'] : ['load'] })
  }

  readonly owned = owned
  readonly facets: GraphFilterFacet<Owned>[] = [
    { label: 'Team', nodeValue: ({ data }) => data?.team }
  ]
  readonly shown = signal<GraphItem<Owned> | null>(null)
  readonly chosen = signal('None')
  readonly onlyPayments = signal(false)
  readonly advice = computed(() => {
    const item = this.shown()
    return item?.type === 'node'
      ? `Ask the ${item.node.data?.team} team`
      : 'A call between two services'
  })
  readonly waiting = { loading: 'One moment' }
  readonly tour = signal<GraphId | undefined>(undefined)
  readonly marked = signal<readonly GraphId[] | undefined>(undefined)
  readonly held = signal<readonly GraphItem[]>([])
  readonly said = signal('None')
  readonly changeText = (items: readonly GraphItem[]): string =>
    `Change ${items
      .map((item) => (item.type === 'node' ? item.node.label : item.edge.id))
      .join(', ')}`
  readonly buttons = (items: readonly GraphItem[]): GraphMenuEntry[] => [
    {
      label: 'Restart',
      icon: 'M12 5V1L7 6l5 5V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7',
      onSelect: () =>
        this.said.set(`Restarted ${this.changeText(items).slice(7)}`)
    },
    {
      label: 'More',
      items: [{ label: 'Leave', onSelect: () => this.marked.set([]) }]
    }
  ]
  reportItems(items: readonly GraphItem[]): void {
    this.held.set(items)
    if (items.length === 0) this.said.set('Closed')
  }
  readonly pointed = signal<GraphItem<Owned> | null>(null)
  readonly owner = computed(() => {
    const item = this.pointed()
    return item?.type === 'node'
      ? `Owned by ${item.node.data?.team}`
      : 'A call between two services'
  })
  readonly pointedName = computed(() => {
    const item = this.pointed()
    return item?.type === 'node' ? item.node.label : 'None'
  })
  readonly removed = signal<readonly GraphId[]>([])
  readonly remaining = computed(() => ({
    nodes: owned.nodes,
    edges: owned.edges!.filter(({ id }) => !this.removed().includes(id!))
  }))
  remove({ id }: EdgeOfButton): void {
    this.removed.update((ids) => [...ids, id])
  }
  readonly menu = (target: GraphMenuTarget<Owned>): GraphMenuEntry[] => [
    target.type === 'node' && {
      label: 'Open runbook',
      icon: 'M6 3h12v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2m2 4v2h7V7z',
      shortcut: 'r',
      onSelect: () => this.chosen.set(`Runbook of ${target.node.label}`)
    },
    {
      label: 'Tell',
      items: () =>
        Promise.resolve(
          ['Team', 'Customers'].map((name) => ({
            label: name,
            onSelect: () => this.chosen.set(`Told ${name}`)
          }))
        )
    }
  ]
  readonly services = services
  readonly history = history
  readonly year = signal(2024)
  readonly yearOf = (node: GraphNode<{ year: number }>) => node.data?.year
  readonly network = network
  readonly networkStyles = networkStyles
  readonly legendSections = legendSections
  readonly ranged: ReturnType<GraphTimelineComponent['selectSpan']> = true
  readonly compared: ReturnType<GraphTimelineComponent['compareSelection']> =
    true
  readonly firstPeriod: ReturnType<GraphTimelineComponent['defaultSpan']> = [
    2020, 2022
  ]
  readonly years = signal<readonly [number, number]>([2020, 2022])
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

  readonly live = signal(orders)
  readonly pinned = signal<readonly GraphId[]>(['shop'])
  readonly action = signal('None')
  readonly selection =
    signal<ReturnType<GraphComponent['selection']>>(undefined)
  readonly startSelection: ReturnType<GraphComponent['defaultSelection']> = {
    selectedNodeIds: ['shop']
  }
  readonly camera = signal<ReturnType<GraphComponent['viewport']>>(undefined)
  readonly startCamera: ReturnType<GraphComponent['defaultViewport']> = {
    zoom: 1
  }
  readonly updatePolicy: ReturnType<GraphComponent['graphUpdatePolicy']> =
    'preserve'
  // Your own layout and renderer factory stay the same object between updates.
  readonly ring: ReturnType<GraphComponent['layout']> = createCircularLayout({
    radius: 90
  })
  readonly createRenderer: ReturnType<GraphComponent['rendererFactory']> = () =>
    new CanvasGraphRenderer({ labels: { mode: 'placement' } })
  readonly highlight: ReturnType<GraphComponent['highlight']> = {
    highlightedNodeIds: ['shop', 'orders'],
    highlightedEdgeIds: ['buy']
  }
  readonly theme: ReturnType<GraphComponent['theme']> = {
    node: { fill: '#0f766e', stroke: '#134e4a' },
    pin: { position: 'top-right', color: '#b45309' }
  }
  readonly selectionLook: ReturnType<GraphComponent['interactionStyles']> = {
    selection: { node: { stroke: '#f59e0b' } }
  }
  readonly styleMode: ReturnType<GraphComponent['interactionStyleMode']> =
    'merge'

  moveOn(timeline: GraphTimelineComponent): void {
    const span = timeline.getSpan()
    if (span) timeline.setSpan([span[0] + 1, span[1] + 1])
  }
  addMail(): void {
    this.live.set(withMail)
  }
  selectOrders(): void {
    this.selection.set({ selectedNodeIds: ['orders'] })
  }
  lookCloser(): void {
    this.camera.set({ zoom: 1.5, center: { x: 0, y: 0 } })
  }
  hover(target: HoverTarget): void {
    if (target?.type === 'node') this.action.set(`Over ${target.nodeId}`)
  }
  openMenu(event: GraphContextMenuEvent): void {
    event.nativeEvent.preventDefault()
    this.action.set(
      event.type === 'node:context-menu'
        ? `Menu for ${event.nodeId}`
        : 'Menu opened'
    )
  }
}

void bootstrapApplication(Example, {
  providers: [provideZonelessChangeDetection()]
})
