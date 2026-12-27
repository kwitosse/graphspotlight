import type { GraphId, RawGraph } from '@graphspotlight/core'
import type { GraphEngine } from '@graphspotlight/engine'
import {
  attachGraphInput,
  type GraphRegionEvent,
  type SelectionState
} from '@graphspotlight/interactions'
import type { GraphRenderer } from '@graphspotlight/renderer'

/** Aliases and rounded positions. No labels, data, attributes or real IDs. */
export interface TraceGraph {
  readonly nodes: readonly {
    readonly id: string
    readonly x: number
    readonly y: number
  }[]
  readonly edges: readonly (readonly [string, string])[]
}
export type TraceStep =
  | {
      readonly kind: 'input'
      readonly type: 'down' | 'move' | 'up' | 'cancel'
      readonly x: number
      readonly y: number
    }
  | {
      readonly kind: 'update'
      readonly policy: 'preserve' | 'replace'
      readonly graph: TraceGraph
    }
  | { readonly kind: 'result'; readonly of: 'update'; readonly value: string }
  | {
      readonly kind: 'result'
      readonly of: 'region'
      readonly value: GraphRegionEvent['phase']
      readonly nodes?: readonly string[]
      /** Whether the app could still accept the proposal at this moment. */
      readonly current?: boolean
    }
  | {
      readonly kind: 'result'
      readonly of: 'graph'
      /** The new graph is on screen, which can be long after the update. */
      readonly value: 'published'
      readonly current?: boolean
    }
  | {
      readonly kind: 'result'
      readonly of: 'callback'
      readonly value: 'returned' | 'threw'
    }
export interface InputTrace {
  readonly schema: 'graph-input-trace'
  readonly version: 1
  readonly view: {
    readonly width: number
    readonly height: number
    readonly x: number
    readonly y: number
    readonly zoom: number
  }
  readonly graph: TraceGraph
  /** `n` counts every step, so a gap or a missing end is visible. */
  readonly steps: readonly (TraceStep & { readonly n: number })[]
  /** Steps that no longer fit. A trace with lost steps cannot be replayed. */
  readonly lost: number
}

const pointerTypes = {
  pointerdown: 'down',
  pointermove: 'move',
  pointerup: 'up',
  pointercancel: 'cancel'
} as const
type PointerName = keyof typeof pointerTypes

/** Attaches graph input and writes down what goes in and what comes out. */
export function recordGraphInput(
  surface: HTMLElement,
  engine: GraphEngine,
  renderer: GraphRenderer,
  options: {
    readonly maxSteps?: number
    readonly onSelectionChange?: (selection: SelectionState) => void
  } = {}
) {
  const { maxSteps = 200 } = options
  const aliases = new Map<string, string>()
  const alias = (id: GraphId) => {
    const key = String(id)
    if (!aliases.has(key)) aliases.set(key, `n${aliases.size + 1}`)
    return aliases.get(key)!
  }
  const describe = (graph: RawGraph): TraceGraph => ({
    nodes: graph.nodes.map(({ id, position }) => ({
      id: alias(id),
      x: Math.round(position?.x ?? 0),
      y: Math.round(position?.y ?? 0)
    })),
    edges: (graph.edges ?? []).map(({ source, target }) => [
      alias(source),
      alias(target)
    ])
  })

  const steps: (TraceStep & { readonly n: number })[] = []
  let count = 0
  // Every field is named here, so nothing else can reach the file.
  const write = (step: TraceStep) => {
    count++
    if (steps.length < maxSteps) steps.push({ n: count, ...step })
  }
  const { width, height, center, zoom } = engine.getViewport()
  const start = {
    view: { width, height, x: center.x, y: center.y, zoom },
    graph: describe({
      nodes: engine.snapshot().nodes.map(({ id, position }) => ({
        id,
        position: position ?? undefined
      })),
      edges: engine
        .snapshot()
        .edges.map(({ source, target }) => ({ source, target }))
    })
  }

  const onPointer = (event: PointerEvent) => {
    const box = surface.getBoundingClientRect()
    write({
      kind: 'input',
      type: pointerTypes[event.type as PointerName],
      x: Math.round(event.clientX - box.left),
      y: Math.round(event.clientY - box.top)
    })
  }
  // Before the graph input, so that a result follows its cause.
  const names = Object.keys(pointerTypes) as PointerName[]
  for (const name of names)
    surface.addEventListener(name, onPointer, { capture: true })

  let proposal: GraphRegionEvent['proposal']
  const offPublished = engine.on('graph:loaded', () =>
    write({
      kind: 'result',
      of: 'graph',
      value: 'published',
      ...(proposal && { current: proposal.isCurrent() })
    })
  )
  const input = attachGraphInput(surface, engine, renderer, {
    policy: {
      hover: false,
      regionSelection: { activation: 'background', nodeMatch: 'center' }
    },
    selectionControlled: true,
    onRegionChange(event) {
      proposal = event.proposal ?? proposal
      if (event.phase === 'updated') return
      const nodes = event.selection?.selectedNodeIds.map(alias)
      write({
        kind: 'result',
        of: 'region',
        value: event.phase,
        ...(nodes && { nodes }),
        ...(proposal && { current: proposal.isCurrent() })
      })
    },
    onSelectionChange(selection) {
      let value: 'returned' | 'threw' = 'threw'
      try {
        options.onSelectionChange?.(selection)
        value = 'returned'
      } finally {
        // The text of an error can contain anything, so it stays out.
        write({ kind: 'result', of: 'callback', value })
      }
    }
  })

  return {
    input,
    updateGraph(graph: RawGraph, policy: 'preserve' | 'replace' = 'preserve') {
      write({ kind: 'update', policy, graph: describe(graph) })
      const value = input.updateGraph(graph, policy)
      write({ kind: 'result', of: 'update', value })
      return value
    },
    trace: (): InputTrace => ({
      schema: 'graph-input-trace',
      version: 1,
      ...start,
      steps: [...steps],
      lost: count - steps.length
    }),
    dispose() {
      offPublished()
      input()
      for (const name of names)
        surface.removeEventListener(name, onPointer, { capture: true })
    }
  }
}

const toGraph = ({ nodes, edges }: TraceGraph): RawGraph => ({
  nodes: nodes.map(({ id, x, y }) => ({ id, position: { x, y } })),
  edges: edges.map(([source, target]) => ({ source, target }))
})

/**
 * Plays a trace on an empty element and returns the new trace. Compare the two:
 * the same steps mean that the behavior is reproduced.
 */
export async function replayGraphInput(
  trace: InputTrace,
  surface: HTMLElement,
  create: (
    graph: RawGraph,
    view: InputTrace['view']
  ) => {
    readonly engine: GraphEngine
    readonly renderer: GraphRenderer
  }
): Promise<InputTrace> {
  if (trace.schema !== 'graph-input-trace' || trace.version !== 1)
    throw new TypeError('This is no input trace that this version can read.')
  if (trace.lost > 0)
    throw new TypeError(
      `The recording is incomplete: ${trace.lost} steps are missing.`
    )
  const { engine, renderer } = create(toGraph(trace.graph), trace.view)
  // A browser accepts pointer capture only for a pointer that is really down.
  surface.setPointerCapture = () => {}
  const throws = trace.steps.some(
    (step) =>
      step.kind === 'result' && step.of === 'callback' && step.value === 'threw'
  )
  const recorder = recordGraphInput(surface, engine, renderer, {
    maxSteps: trace.steps.length + 50,
    onSelectionChange() {
      if (throws) throw new Error('The recorded callback failed.')
    }
  })
  try {
    for (const step of trace.steps) {
      if (step.kind === 'update')
        recorder.updateGraph(toGraph(step.graph), step.policy)
      else if (step.kind === 'input') {
        const box = surface.getBoundingClientRect()
        const PointerEvent = surface.ownerDocument.defaultView!.PointerEvent
        surface.dispatchEvent(
          new PointerEvent(`pointer${step.type}`, {
            bubbles: true,
            cancelable: true,
            pointerId: 1,
            pointerType: 'mouse',
            isPrimary: true,
            button: step.type === 'move' ? -1 : 0,
            buttons: step.type === 'up' ? 0 : 1,
            clientX: box.left + step.x,
            clientY: box.top + step.y
          })
        )
      }
      // A deferred update is published right after the event that released it.
      await Promise.resolve()
    }
    return recorder.trace()
  } finally {
    recorder.dispose()
    engine.destroy()
  }
}
