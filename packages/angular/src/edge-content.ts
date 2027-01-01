import {
  Component,
  contentChild,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  input,
  signal,
  TemplateRef,
  viewChild,
  ViewContainerRef,
  type EmbeddedViewRef,
  type OnChanges,
  type OnInit
} from '@angular/core'
import type {
  GraphEdgeContentItem,
  GraphEdgeContentOptions,
  GraphEdgeLineItem,
  GraphEdgeLineOptions,
  GraphEngine
} from '@graphspotlight/engine'
import {
  CARD_AREA_STYLE,
  CARD_LAYER_STYLE,
  createEdgeContentHost,
  createEdgeLineHost,
  LINE_AREA_STYLE,
  LINE_LAYER_STYLE,
  type EdgeContentEntry,
  type EdgeContentHost
} from '@graphspotlight/engine/internal'

import type { ControlHandle } from '@graphspotlight/engine/internal'
import { useControl } from './control.js'

// Templates are not generic. `any` lets an app use its own records in `data`.
/* eslint-disable @typescript-eslint/no-explicit-any */

/** @experimental */
export interface GraphEdgeTemplateContext {
  /** The edge, for `let-edge`. */
  readonly $implicit: GraphEdgeContentItem<any>
}

/**
 * Marks the content of `graphspotlight-edge-content`, so that the compiler knows
 * the type of `let-edge`.
 *
 * @experimental
 */
@Directive({ selector: 'ng-template[graphspotlightEdge]', standalone: true })
export class GraphEdgeDirective {
  readonly template = inject<TemplateRef<GraphEdgeTemplateContext>>(TemplateRef)

  /** Tells the compiler what `let-edge` is. */
  static ngTemplateContextGuard(
    _directive: GraphEdgeDirective,
    context: unknown
  ): context is GraphEdgeTemplateContext {
    return Boolean(context)
  }
}

/** @experimental */
export interface GraphEdgeLineTemplateContext {
  /** The edge with its `path` and both ends, for `let-edge`. */
  readonly $implicit: GraphEdgeLineItem<any>
}

/**
 * Marks the content of `graphspotlight-edge-line`, so that the compiler knows the
 * type of `let-edge`.
 *
 * @experimental
 */
@Directive({
  selector: 'ng-template[graphspotlightEdgeLine]',
  standalone: true
})
export class GraphEdgeLineDirective {
  readonly template =
    inject<TemplateRef<GraphEdgeLineTemplateContext>>(TemplateRef)

  /** Tells the compiler what `let-edge` is. */
  static ngTemplateContextGuard(
    _directive: GraphEdgeLineDirective,
    context: unknown
  ): context is GraphEdgeLineTemplateContext {
    return Boolean(context)
  }
}

/** Fills the element around it with the template of one edge. */
@Directive({ selector: '[graphspotlightEdgeItem]', standalone: true })
export class EdgeContentItemDirective implements OnInit, OnChanges {
  readonly entry = input.required<EdgeContentEntry>({
    alias: 'graphspotlightEdgeItem'
  })
  readonly host = input.required<EdgeContentHost>()
  readonly template = input.required<TemplateRef<GraphEdgeTemplateContext>>()

  private readonly container = inject(ViewContainerRef)
  private readonly anchor = inject<ElementRef<Comment>>(ElementRef)
  private readonly destroyed = inject(DestroyRef)
  private shown: TemplateRef<GraphEdgeTemplateContext> | undefined
  private view: EmbeddedViewRef<{ $implicit: GraphEdgeContentItem }> | undefined

  ngOnChanges(): void {
    const template = this.template()
    const { edge } = this.entry()
    if (this.view && this.shown === template) {
      this.view.context.$implicit = edge
      this.view.markForCheck()
      return
    }
    this.shown = template
    this.container.clear()
    this.view = this.container.createEmbeddedView<{
      $implicit: GraphEdgeContentItem
    }>(template, { $implicit: edge })
  }

  ngOnInit(): void {
    this.destroyed.onDestroy(
      this.host().attachItem(
        this.entry().key,
        this.anchor.nativeElement.parentElement!
      )
    )
  }
}

/**
 * Your own content on edges, for example a button, a badge or a field. Write it
 * as `<ng-template graphspotlightEdge let-edge>` inside this element, and this
 * element inside `graphspotlight-graph`. It follows the line when the camera or a
 * node moves. A click on it is a click on the edge, except on its buttons, links
 * and fields. Use the element more than once for content at several places of a
 * line.
 *
 * The drawn name of an edge with content is hidden. Exported images do not
 * contain the content. Works with Canvas and WebGL.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-edge-content',
  standalone: true,
  imports: [EdgeContentItemDirective],
  template: `<div [style]="areaStyle">
    <div #layer [style]="layerStyle">
      @if (content(); as content) {
        @for (entry of entries(); track entry.key) {
          <div>
            <ng-container
              [graphspotlightEdgeItem]="entry"
              [host]="host"
              [template]="content.template"
            />
          </div>
        }
      }
    </div>
  </div>`,
  styles: [':host { display: contents; }']
})
export class GraphEdgeContentComponent {
  /** Only needed outside the graph: the engine from its `ready` output. */
  readonly engine = input<GraphEngine<any, any> | null>()
  /** Which edges have content. The others keep their name. Defaults to all. */
  readonly when = input<(edge: GraphEdgeContentItem<any>) => boolean>()
  /** From 0 at the source to 1 at the target. Defaults to 0.5. */
  readonly at = input<number>()
  /** Keeps the size of the content while people zoom. */
  readonly fixedSize = input(false)
  /** Draws the name of an edge although it has content. */
  readonly keepLabel = input(false)
  /** No content below this zoom. Defaults to 0.3, and to 0 with `fixedSize`. */
  readonly minZoom = input<number>()

  protected readonly content = contentChild(GraphEdgeDirective)
  protected readonly entries = signal<readonly EdgeContentEntry[]>([])
  protected readonly host = createEdgeContentHost((entries) =>
    this.entries.set(entries)
  )
  protected readonly areaStyle = CARD_AREA_STYLE
  protected readonly layerStyle = CARD_LAYER_STYLE
  private readonly layer = viewChild.required<ElementRef<HTMLElement>>('layer')

  constructor() {
    useControl<
      GraphEdgeContentOptions<any>,
      ControlHandle<GraphEdgeContentOptions<any>>
    >(
      this.engine,
      () => ({
        when: this.when(),
        at: this.at(),
        fixedSize: this.fixedSize(),
        keepLabel: this.keepLabel(),
        minZoom: this.minZoom()
      }),
      (engine, options) =>
        this.host.connect(engine as never, this.layer().nativeElement, options)
    )
  }
}

/**
 * Your own SVG elements as the lines of edges. Write them as
 * `<ng-template graphspotlightEdgeLine let-edge>` inside this element, with the
 * prefix `svg:`, for example `<svg:path [attr.d]="edge.path" />`. Put this element
 * inside `graphspotlight-graph`. The lines lie below the nodes and follow them.
 * Hovering, clicking and the keyboard work as with drawn lines.
 *
 * Exported images show ordinary lines instead. Works with Canvas and WebGL.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-edge-line',
  standalone: true,
  imports: [EdgeContentItemDirective],
  template: `<div [style]="areaStyle" aria-hidden="true">
    <svg #layer [style]="layerStyle">
      @if (content(); as content) {
        @for (entry of entries(); track entry.key) {
          <g>
            <ng-container
              [graphspotlightEdgeItem]="entry"
              [host]="host"
              [template]="$any(content.template)"
            />
          </g>
        }
      }
    </svg>
  </div>`,
  styles: [':host { display: contents; }']
})
export class GraphEdgeLineComponent {
  /** Only needed outside the graph: the engine from its `ready` output. */
  readonly engine = input<GraphEngine<any, any> | null>()
  /** Which edges you draw. The graph draws the others. Defaults to all. */
  readonly when = input<(edge: GraphEdgeContentItem<any>) => boolean>()
  /** Ordinary lines below this zoom. Defaults to 0.3. */
  readonly minZoom = input<number>()

  protected readonly content = contentChild(GraphEdgeLineDirective)
  protected readonly entries = signal<readonly EdgeContentEntry[]>([])
  protected readonly host = createEdgeLineHost((entries) =>
    this.entries.set(entries)
  ) as unknown as EdgeContentHost
  protected readonly areaStyle = LINE_AREA_STYLE
  protected readonly layerStyle = LINE_LAYER_STYLE
  private readonly layer =
    viewChild.required<ElementRef<SVGSVGElement>>('layer')

  constructor() {
    useControl<
      GraphEdgeLineOptions<any>,
      ControlHandle<GraphEdgeLineOptions<any>>
    >(
      this.engine,
      () => ({ when: this.when(), minZoom: this.minZoom() }),
      (engine, options) =>
        this.host.connect(engine as never, this.layer().nativeElement, options)
    )
  }
}
