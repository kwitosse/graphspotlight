import {
  Component,
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  TemplateRef,
  untracked,
  viewChild,
  ViewContainerRef,
  type AfterViewInit,
  type EmbeddedViewRef,
  type OnChanges,
  type OnInit
} from '@angular/core'
import type { GraphNodeContent } from '@graphspotlight/engine'
import {
  attachGraphRow,
  CARD_AREA_STYLE,
  CARD_GROUP,
  CARD_LAYER_STYLE,
  type AttachedGraphRow,
  type NodeCard,
  type NodeCardGroup,
  type NodeCardHost
} from '@graphspotlight/engine/internal'

// Templates are not generic. `any` lets an app use its own records in `data`.
/* eslint-disable @typescript-eslint/no-explicit-any */

/** @experimental */
export interface GraphNodeTemplateContext {
  /** The node, for `let-node`. */
  readonly $implicit: GraphNodeContent<any>
}

/**
 * Draws every node as your own content, for example a card with a button. Write
 * it as `<ng-template graphspotlightNode let-node>` inside
 * `graphspotlight-graph`. The graph measures the content, keeps the cards apart
 * in the layout and ends the edges at their border. Drag, click and hover work
 * on the whole card except on its buttons, links and fields. Closed groups stay
 * drawn nodes. An exported image shows a box with the name of the node in place
 * of a card. Needs the Canvas renderer.
 *
 * @experimental
 */
@Directive({ selector: 'ng-template[graphspotlightNode]', standalone: true })
export class GraphNodeDirective {
  readonly template = inject<TemplateRef<GraphNodeTemplateContext>>(TemplateRef)

  /** Tells the compiler what `let-node` is. */
  static ngTemplateContextGuard(
    _directive: GraphNodeDirective,
    context: unknown
  ): context is GraphNodeTemplateContext {
    return Boolean(context)
  }
}

/** Fills the element around it with the template of one node. */
@Directive({ selector: '[graphspotlightNodeCard]', standalone: true })
export class NodeCardDirective implements OnInit, OnChanges {
  readonly card = input.required<NodeCard>({
    alias: 'graphspotlightNodeCard'
  })
  readonly host = input.required<NodeCardHost>()
  readonly template = input.required<TemplateRef<GraphNodeTemplateContext>>()

  private readonly container = inject(ViewContainerRef)
  private readonly anchor = inject<ElementRef<Comment>>(ElementRef)
  private readonly destroyed = inject(DestroyRef)
  private shown: TemplateRef<GraphNodeTemplateContext> | undefined
  private view: EmbeddedViewRef<{ $implicit: GraphNodeContent }> | undefined

  ngOnChanges(): void {
    const template = this.template()
    const { node } = this.card()
    if (this.view && this.shown === template) {
      this.view.context.$implicit = node
      this.view.markForCheck()
      return
    }
    this.shown = template
    this.container.clear()
    this.view = this.container.createEmbeddedView<{
      $implicit: GraphNodeContent
    }>(template, { $implicit: node })
  }

  ngOnInit(): void {
    this.destroyed.onDestroy(
      this.host().attachCard(
        this.card().key,
        this.anchor.nativeElement.parentElement!
      )
    )
  }
}

/** The cards of `graphspotlightNode`, placed over the Canvas. */
@Component({
  selector: 'graphspotlight-node-cards',
  standalone: true,
  imports: [NodeCardDirective],
  template: `<div [style]="areaStyle">
    <div #layer [style]="layerStyle">
      @for (group of groups(); track group.key) {
        <div [style]="groupStyle">
          @for (card of group.cards; track card.key) {
            <div>
              <ng-container
                [graphspotlightNodeCard]="card"
                [host]="host()"
                [template]="template()"
              />
            </div>
          }
        </div>
      }
    </div>
  </div>`,
  styles: [':host { display: contents; }']
})
export class NodeCardsComponent implements AfterViewInit {
  readonly host = input.required<NodeCardHost>()
  readonly groups = input.required<readonly NodeCardGroup[]>()
  readonly template = input.required<TemplateRef<GraphNodeTemplateContext>>()

  protected readonly areaStyle = CARD_AREA_STYLE
  protected readonly layerStyle = CARD_LAYER_STYLE
  protected readonly groupStyle = CARD_GROUP
  private readonly layer = viewChild.required<ElementRef<HTMLElement>>('layer')
  private readonly destroyed = inject(DestroyRef)

  ngAfterViewInit(): void {
    this.destroyed.onDestroy(
      this.host().attachLayer(this.layer().nativeElement)
    )
  }
}

/**
 * Makes an element a row of a card in `graphspotlightNode` that edges can
 * connect to, for example `<div [graphspotlightRow]="column.name">`. An edge
 * names it in its attributes `sourceRow` and `targetRow`. The line ends beside
 * the row and follows when the card changes.
 *
 * A click on a row highlights everything that leads to it and everything that
 * it leads to. Style the rows with `[data-selected]` and `[data-on-path]`. In a
 * selected node, the Tab key reaches the rows, and Enter selects one.
 *
 * @experimental
 */
@Directive({ selector: '[graphspotlightRow]', standalone: true })
export class GraphRowDirective {
  /** Names the row for `sourceRow` and `targetRow`. Unique within its node. */
  readonly rowId = input.required<string>({ alias: 'graphspotlightRow' })
  /** `false` leaves clicks and keys to the card. Defaults to true. */
  readonly rowSelectable = input(true)

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement
    let row: AttachedGraphRow | undefined
    effect(() => {
      const options = { id: this.rowId(), selectable: this.rowSelectable() }
      untracked(() => {
        if (row) row.update(options)
        else row = attachGraphRow(element, options)
      })
    })
    inject(DestroyRef).onDestroy(() => row?.dispose())
  }
}
