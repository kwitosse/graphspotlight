import '@angular/compiler'
import {
  Component,
  provideZonelessChangeDetection,
  signal
} from '@angular/core'
import { bootstrapApplication } from '@angular/platform-browser'
import {
  GraphComponent,
  GraphNodeDirective,
  GraphRowDirective,
  type GraphNodeTemplateContext,
  type GraphRowPath
} from '@graphspotlight/angular'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import '../../../shared/node-cards.css'

interface Table {
  readonly columns: readonly string[]
}

const table = (id: string, ...columns: string[]) => ({
  id,
  label: id,
  data: { columns }
})
/** An edge names the rows that it connects in its attributes. */
const link = (from: string, to: string) => {
  const [source, sourceRow] = from.split('.')
  const [target, targetRow] = to.split('.')
  return {
    id: `${from} to ${to}`,
    source,
    target,
    attributes: { sourceRow, targetRow }
  }
}
const graph = {
  nodes: [
    table('raw_orders', 'id', 'customer', 'net', 'tax'),
    table('raw_customers', 'id', 'country'),
    table('orders', 'customer_id', 'total'),
    table('customers', 'customer_id', 'country'),
    table('revenue', 'country', 'total')
  ],
  edges: [
    link('raw_orders.customer', 'orders.customer_id'),
    link('raw_orders.net', 'orders.total'),
    link('raw_orders.tax', 'orders.total'),
    link('raw_customers.id', 'customers.customer_id'),
    link('raw_customers.country', 'customers.country'),
    link('customers.country', 'revenue.country'),
    link('orders.total', 'revenue.total')
  ]
}
/** A column without lines has no path to show. */
const linked = new Set(
  graph.edges.flatMap(({ source, target, attributes }) => [
    `${source}.${attributes.sourceRow}`,
    `${target}.${attributes.targetRow}`
  ])
)
// Keep the layout outside the component. A new object runs it again.
const layout = createHierarchicalLayout<Table>({
  direction: 'LR',
  edgeRouting: 'orthogonal',
  rankSpacing: 90
})
const inWords = (path: GraphRowPath | null) =>
  path
    ? path.rows.map(({ nodeId, rowId }) => `${nodeId}.${rowId}`).join(', ')
    : 'None'

/** What `[(selectedRow)]` keeps, and what `let-node` is in the template. */
type Selected = NonNullable<ReturnType<GraphComponent['selectedRow']>> | null
type NodeOfCard = GraphNodeTemplateContext['$implicit']
/** A template that a component of your own can pass on. */
export type CardTemplate = GraphNodeDirective['template']
export const isCardContext = GraphNodeDirective.ngTemplateContextGuard
/** What a row of a card takes. */
export type Row = {
  readonly id: ReturnType<GraphRowDirective['rowId']>
  readonly selectable: ReturnType<GraphRowDirective['rowSelectable']>
}

@Component({
  selector: 'example-app',
  imports: [GraphComponent, GraphNodeDirective, GraphRowDirective],
  template: `
    <h1>Your own components as nodes in Angular</h1>
    <div class="graph">
      <graphspotlight-graph
        ariaLabel="Tables"
        [graph]="graph"
        [layout]="layout"
        [(selectedRow)]="selectedRow"
        (selectedRowPathChange)="path.set(inWords($event))"
      >
        <ng-template graphspotlightNode let-node>
          <div class="table" [class.selected]="node.selected">
            <header>
              {{ node.id }}
              <button
                type="button"
                [attr.aria-expanded]="!closed().has(node.id)"
                [attr.aria-label]="'Columns of ' + node.id"
                (click)="toggle(node.id)"
              >
                {{ closed().has(node.id) ? '+' : '−' }}
              </button>
            </header>
            <!-- The lines of a closed table end at its border. -->
            @if (!closed().has(node.id)) {
              @for (column of node.data.columns; track column) {
                <div
                  class="column"
                  [graphspotlightRow]="column"
                  [rowSelectable]="linked.has(node.id + '.' + column)"
                >
                  {{ column }}
                </div>
              }
            }
          </div>
        </ng-template>
      </graphspotlight-graph>
    </div>
    <output aria-label="Column path">{{ path() }}</output>
  `
})
class Example {
  protected readonly graph = graph
  protected readonly layout = layout
  protected readonly linked = linked
  protected readonly inWords = inWords
  protected readonly closed = signal<ReadonlySet<NodeOfCard['id']>>(new Set())
  protected readonly selectedRow = signal<Selected>(null)
  protected readonly path = signal('None')

  protected toggle(name: NodeOfCard['id']): void {
    this.closed.update((closed) => {
      const next = new Set(closed)
      if (!next.delete(name)) next.add(name)
      return next
    })
  }
}

void bootstrapApplication(Example, {
  providers: [provideZonelessChangeDetection()]
})
