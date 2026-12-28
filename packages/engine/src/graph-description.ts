import type { ResolvedTheme } from '@graphspotlight/renderer'

import type { GraphEngine } from './graph-engine.js'
import { keepAttributes, paintPanel, PANEL_STYLE } from './graph-items.js'
import { findReadingDirection } from './reading-direction.js'

/** What a description tells about the graph as it is drawn now. */
export interface GraphSummary {
  /** Drawn nodes. A closed group is one of them. */
  readonly nodeCount: number
  readonly edgeCount: number
  /** Separate parts of the graph with at least one edge each. */
  readonly partCount: number
  readonly nodesWithoutEdges: number
  readonly groups: readonly {
    readonly label: string
    readonly isClosed: boolean
    /** Nodes inside, also those in inner groups. */
    readonly nodeCount: number
  }[]
  /**
   * Up to three nodes with the most edges. Empty when no node stands out, for
   * example in a ring.
   */
  readonly mostConnected: readonly {
    readonly label: string
    readonly edgeCount: number
  }[]
  /** Where most arrows point on the screen, or null without a direction. */
  readonly direction: 'right' | 'left' | 'down' | 'up' | null
  /**
   * The longest way along the arrows. Null without arrows, and when they form a
   * loop.
   */
  readonly longestChain: {
    readonly from: string
    readonly to: string
    readonly steps: number
  } | null
  readonly hasLoops: boolean
  /** Nodes that a filter or something else hides now. */
  readonly hiddenNodeCount: number
}

export interface GraphDescriptionOptions {
  /** Returns your own text, for example in another language. */
  readonly text?: (summary: GraphSummary) => string
  /** Receives an error of `text`. Without it, it is thrown. */
  readonly onError?: (error: unknown) => void
}

export interface GraphDescriptionHandle {
  /** Removes the text and its link to the graph. */
  (): void
  update(options: GraphDescriptionOptions): void
}

/**
 * What the later code gets handed over. A static import from there would move
 * the file into a download of its own, or into the first one.
 */
export interface DescriptionParts {
  /** The element that people see, or null for screen readers only. */
  readonly shown: {
    readonly element: HTMLElement
    paint(theme: ResolvedTheme): void
    restore(): void
  } | null
  readonly findReadingDirection: typeof findReadingDirection
}

let kernel: typeof import('./graph-summary.js') | undefined

/**
 * Describes the graph in a few sentences for people who do not see it: how much
 * there is, its groups, the most connected nodes and the longest chain. The text
 * follows filters, groups and new data, and screen readers read it with the name
 * of the graph. Pass an element to show it to everyone, or null for screen
 * readers only. The code loads after the first picture. Works with every
 * renderer.
 */
export function attachGraphDescription<NodeData, EdgeData>(
  element: HTMLElement | null,
  engine: GraphEngine<NodeData, EdgeData>,
  options: GraphDescriptionOptions = {}
): GraphDescriptionHandle {
  return attach(
    engine,
    options,
    element && {
      element,
      restore: keepAttributes(element, ['id', 'style']),
      paint(theme) {
        element.style.cssText = `${PANEL_STYLE}max-width:320px;padding:6px 10px;`
        paintPanel(element, theme)
      }
    }
  )
}

/**
 * The description of every `Graph` component. Smaller than
 * `attachGraphDescription`, because it is part of the first download.
 *
 * @internal
 */
export const attachHiddenDescription = <NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  options: GraphDescriptionOptions
): GraphDescriptionHandle => attach(engine, options, null)

function attach<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphDescriptionOptions,
  shown: DescriptionParts['shown']
): GraphDescriptionHandle {
  let options = initialOptions
  let active = true
  let description:
    | ReturnType<typeof import('./graph-summary.js').createDescription>
    | undefined
  const load = async () => {
    // The first picture comes first.
    await new Promise((resolve) => setTimeout(resolve, 200))
    if (!active) return
    try {
      kernel ??= await import('./graph-summary.js')
    } catch {
      // The graph works without it, for example offline.
      return
    }
    if (active)
      description = kernel.createDescription(engine, () => options, {
        shown,
        findReadingDirection
      })
  }
  void load()
  return Object.assign(
    () => {
      active = false
      description?.remove()
    },
    {
      update(next: GraphDescriptionOptions) {
        const isNew = next.text !== options.text
        options = next
        if (isNew) description?.refresh()
      }
    }
  )
}
