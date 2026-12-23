<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import type { RawGraph } from '@graphspotlight/core'
  import {
    createGraphEngine,
    startInitialLayout,
    updateGraphPresentation,
    type GraphEngine,
    type GraphPresentation
  } from '@graphspotlight/engine'
  import {
    attachGraphInput,
    attachGraphItemList,
    createSelectionState,
    selectionToInteractionRenderState,
    type SelectionState
  } from '@graphspotlight/interactions'
  import { CanvasGraphRenderer } from '@graphspotlight/renderer'
  import type { GraphProps } from './props.js'

  const props: GraphProps = $props()
  let surface = $state<HTMLDivElement>()
  let engine = $state.raw<GraphEngine | null>(null)
  let appliedGraph: RawGraph | undefined
  let applied: GraphPresentation = {}
  let layoutRequest = $state(0)
  // The initial layout placed the nodes, so it may place revealed ones too.
  let rearrange = false

  const presentation = (): GraphPresentation => ({
    styleRules: props.styleRules,
    edgeAnchors: props.edgeAnchors,
    viewFilters: props.viewFilters
  })

  function updatePresentation(mounted: GraphEngine): boolean {
    const previous = applied
    applied = presentation()
    const result = updateGraphPresentation(mounted, previous, applied)
    for (const error of result.errors) props.onerror?.(error)
    return result.needsLayout
  }

  function select(target: GraphEngine, selection: SelectionState) {
    const next = createSelectionState(selection)
    target.setInteractionState(
      selectionToInteractionRenderState(next, target.getInteractionState())
    )
    props.onselectionChange?.(next)
  }

  onMount(() => {
    if (!surface) return
    const renderer = new CanvasGraphRenderer()
    const graph = props.graph
    let mounted: GraphEngine
    try {
      applied = presentation()
      mounted = createGraphEngine({ graph, renderer, ...applied })
    } catch (error) {
      props.onerror?.(error)
      return
    }
    appliedGraph = graph
    const detach = attachGraphInput(surface, mounted, renderer, {
      policy: () => props.interactive ?? {},
      get cursorFeedback() {
        return props.cursorFeedback ?? true
      },
      get highlightNeighbors() {
        return props.highlightNeighbors
      },
      get tooltip() {
        return props.tooltip
      },
      onSelectionChange: (selection) => select(mounted, selection),
      get onNodeDoubleClick() {
        return props.onnodeDoubleClick
      },
      onViewportChange: (viewport) => props.onviewportChange?.(viewport)
    })
    const unsubscribe = mounted.onAny((event) => props.ongraphEvent?.(event))
    const dispose = () => {
      engine = null
      try {
        unsubscribe()
        detach()
      } finally {
        mounted.destroy()
      }
    }
    try {
      mounted.mount(surface)
      engine = mounted
      props.onready?.(mounted)
    } catch (error) {
      dispose()
      props.onerror?.(error)
    }
    return dispose
  })

  $effect(() => {
    const mounted = engine
    const itemList = props.itemList
    if (!mounted || !surface || itemList === false) return
    const host = surface
    return untrack(() =>
      attachGraphItemList(
        host,
        mounted,
        {
          policy: () => props.interactive ?? {},
          onSelectionChange: (selection) => select(mounted, selection),
          onViewportChange: (viewport) => props.onviewportChange?.(viewport)
        },
        itemList
      )
    )
  })

  $effect(() => {
    const mounted = engine
    const { graph, createLayout } = props
    // svelte-package drops a bare read, so the counter needs a real use.
    if (!mounted || layoutRequest < 0) return
    return untrack(() => {
      let active = true
      let layout: ReturnType<NonNullable<GraphProps['createLayout']>> | undefined
      let cancel: (() => void) | undefined
      try {
        if (appliedGraph !== graph) {
          if (applied.viewFilters !== props.viewFilters) {
            // Never run the old filters on the new graph, or the reverse.
            mounted.setViewFilters([])
            applied = { ...applied, viewFilters: undefined }
          }
          mounted.loadGraph(graph)
          appliedGraph = graph
          rearrange = false
          updatePresentation(mounted)
        }
        layout = createLayout?.()
        const job = layout
          ? mounted.startLayout(layout, { fitToView: true })
          : createLayout === undefined
            ? startInitialLayout(mounted, { rearrange })
            : undefined
        if (job) {
          rearrange = createLayout === undefined
          cancel = job.cancel
          void job.finished.catch((error: unknown) => {
            if (active) props.onerror?.(error)
          })
        } else {
          mounted.fitToView()
        }
      } catch (error) {
        props.onerror?.(error)
      }
      return () => {
        active = false
        try {
          cancel?.()
        } finally {
          layout?.dispose?.()
        }
      }
    })
  })

  $effect(() => {
    const mounted = engine
    void presentation()
    if (!mounted) return
    untrack(() => {
      if (updatePresentation(mounted)) layoutRequest += 1
    })
  })
</script>

<div
  bind:this={surface}
  role="region"
  aria-label={props.ariaLabel ?? 'Graph'}
  style="width: 100%; height: 100%; min-width: 0; min-height: 0;"
></div>
