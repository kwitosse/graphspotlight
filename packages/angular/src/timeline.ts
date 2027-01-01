import { Component, input, output } from '@angular/core'
import type { GraphEdge, GraphNode } from '@graphspotlight/core'
import {
  attachGraphTimeline,
  type GraphItemTime,
  type GraphTime,
  type GraphTimelineTexts
} from '@graphspotlight/engine'
import { idleTimeline } from '@graphspotlight/engine/internal'
import { ElementControl, connectElement } from './control.js'

// Written out, because the compiler would put a path of this repository into the
// published types of the inputs.
/* eslint-disable @typescript-eslint/no-explicit-any -- Lets both name the type of your data. */
type NodeTime = (node: GraphNode<any>) => GraphItemTime
type EdgeTime = (edge: GraphEdge<any>) => GraphItemTime
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * A slider with a play button that shows the graph as it was at one moment, or
 * during a span with `selectSpan`. Put it inside `graphspotlight-graph` and say
 * when nodes or edges exist. Nodes keep their places while others come and go.
 * Works with every renderer.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-timeline',
  standalone: true,
  // Hidden until the graph is there.
  template: '<div #element style="display: none"></div>',
  styles: [
    ':host { display: block; }',
    ':host([data-inside]) { position: absolute; right: 12px; bottom: 12px; left: 12px; z-index: 100; }'
  ],
  host: { '[attr.data-inside]': 'engine() === undefined ? "" : null' }
})
export class GraphTimelineComponent extends ElementControl {
  /**
   * When a node exists. Without it, or without a value, a node exists as long
   * as one of its edges that has a time.
   */
  readonly nodeTime = input<NodeTime>()
  /**
   * When an edge exists. It never shows without both of its nodes. Without a
   * value, it exists as long as both nodes do.
   */
  readonly edgeTime = input<EdgeTime>()
  /** Defaults to the first and the last moment in the data. */
  readonly range = input<readonly [GraphTime, GraphTime]>()
  /**
   * Moves in steps of this size, in milliseconds for dates. Years and other
   * whole numbers move in steps of one.
   */
  readonly step = input<number>()
  /** Where it starts. Defaults to the end, or to the start with `autoPlay`. */
  readonly defaultTime = input<GraphTime>()
  /**
   * Shows everything between two moments instead of one moment. Two handles set
   * the start and the end, and dragging between them moves both.
   */
  readonly selectSpan = input(false)
  /** Where the span starts and ends. Defaults to everything. */
  readonly defaultSpan = input<readonly [GraphTime, GraphTime]>()
  /** Adds bars for the selected nodes, their edges and the selected edges. */
  readonly compareSelection = input(false)
  /**
   * Plays once the graph is arranged. Stays off for people who asked their
   * system for less motion.
   */
  readonly autoPlay = input(false)
  /** Time to play the whole range. Defaults to 15 seconds. */
  readonly playDurationMs = input<number>()
  /** Text for a moment. Defaults to a date in the language of the browser. */
  readonly formatTime = input<(time: number) => string>()
  /** Translate the names that screen readers announce. */
  readonly labels = input<GraphTimelineTexts>()

  /**
   * Dates arrive in milliseconds, so use `new Date(time)`. With `selectSpan`,
   * use `spanChange`.
   */
  readonly timeChange = output<number>()
  /** The start and the end with `selectSpan`. Both are included. */
  readonly spanChange = output<readonly [number, number]>()
  readonly playingChange = output<boolean>()

  private readonly control = connectElement(
    this,
    attachGraphTimeline,
    idleTimeline
  )

  /** Starts again from the beginning when the end is reached. */
  play(): void {
    this.control().play()
  }

  pause(): void {
    this.control().pause()
  }

  isPlaying(): boolean {
    return this.control().isPlaying()
  }

  /** Null while no item has a time. With `selectSpan`, the end of the span. */
  getTime(): number | null {
    return this.control().getTime()
  }

  setTime(time: GraphTime): void {
    this.control().setTime(time)
  }

  /** Null without `selectSpan`, and while no item has a time. */
  getSpan(): readonly [number, number] | null {
    return this.control().getSpan()
  }

  /** Does nothing without `selectSpan`. */
  setSpan(span: readonly [GraphTime, GraphTime]): void {
    this.control().setSpan(span)
  }
}
