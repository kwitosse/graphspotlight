import {
  Component,
  type ElementRef,
  input,
  output,
  viewChild
} from '@angular/core'
import {
  attachGraphEventTimeline,
  type GraphEventTimelineHandle,
  type GraphEventTimelineOptions,
  type GraphEventTimelineSort,
  type GraphEventTimelineTexts
} from '@graphspotlight/event-timeline'
import type { GraphId } from '@graphspotlight/core'
import type { GraphEngine, GraphTime } from '@graphspotlight/engine'

import { inZone, useControl } from './explore.js'

// The components are not generic. `any` lets an app use its own records.
/* eslint-disable @typescript-eslint/no-explicit-any */
type EventOptions = GraphEventTimelineOptions<any, any>
type Engine = GraphEngine<any, any>
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * The edges that have a time, for a place next to `graphspotlight-graph`: one
 * row per node, and each event as a line between the two rows that it connects.
 * Many events close together become one mark with a number, which opens when
 * people zoom in. It fills its parent. Works with every renderer.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-event-timeline',
  standalone: true,
  template: '<div #element></div>',
  styles: [':host { display: block; height: 100%; }']
})
export class GraphEventTimelineComponent {
  /** The engine from the `ready` output of the graph. */
  readonly engine = input<Engine | null>()
  /**
   * When an edge happens: a moment, a span or a list of them. Defaults to the
   * field in `data` that holds a date in most edges.
   */
  readonly edgeTime = input<EventOptions['edgeTime']>()
  /**
   * Puts rows with the same text under one heading. Defaults to the open groups
   * of the graph. `false` turns headings off.
   */
  readonly groupBy = input<EventOptions['groupBy']>()
  /** How the rows start. Defaults to `first`. */
  readonly defaultSort = input<GraphEventTimelineSort>()
  /** Nodes whose rows start on top and stay there. */
  readonly defaultPinned = input<readonly GraphId[]>()
  /** The time in sight at the start. Defaults to all events. */
  readonly defaultRange = input<EventOptions['defaultRange']>()
  /** Fades everything in the graph that does not happen in the time in sight. */
  readonly fadeOutside = input(false)
  /** Text for a moment. */
  readonly formatTime = input<EventOptions['formatTime']>()
  /** Translate the texts. */
  readonly labels = input<GraphEventTimelineTexts>()
  /** The time in sight. For dates, use `new Date(time)`. */
  readonly rangeChange = output<readonly [number, number]>()
  /** The nodes with a pinned row, for example to store them. */
  readonly pinnedChange = output<readonly GraphId[]>()

  private readonly run = inZone()
  private readonly element =
    viewChild.required<ElementRef<HTMLElement>>('element')
  private readonly handle = useControl<EventOptions, GraphEventTimelineHandle>(
    this.engine,
    () => ({
      edgeTime: this.edgeTime(),
      groupBy: this.groupBy(),
      defaultSort: this.defaultSort(),
      defaultPinned: this.defaultPinned(),
      defaultRange: this.defaultRange(),
      fadeOutside: this.fadeOutside(),
      formatTime: this.formatTime(),
      labels: this.labels(),
      onRangeChange: (range) => this.run(() => this.rangeChange.emit(range)),
      onPinnedChange: (nodeIds) =>
        this.run(() => this.pinnedChange.emit(nodeIds))
    }),
    (engine, options) =>
      attachGraphEventTimeline(this.element().nativeElement, engine, options)
  )

  /** The time in sight, or null while there are no events. */
  getRange(): readonly [number, number] | null {
    return this.handle()?.getRange() ?? null
  }
  setRange(range: readonly [GraphTime, GraphTime]): void {
    this.handle()?.setRange(range)
  }
  /** Shows the time of all events. */
  showAll(): void {
    this.handle()?.showAll()
  }
}
