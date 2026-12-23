<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import type { RawGraph } from '@graphspotlight/core'
  import {
    createGraphEngine,
    startInitialLayout,
    type GraphEngine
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
      mounted = createGraphEngine({ graph, renderer })
    } catch (error) {
      props.onerror?.(error)
      return
    }
    appliedGraph = graph
    const detach = attachGraphInput(surface, mounted, renderer, {
      onSelectionChange: (selection) => select(mounted, selection),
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
    if (!mounted) return
    return untrack(() => {
      let active = true
      let layout: ReturnType<NonNullable<GraphProps['createLayout']>> | undefined
      let cancel: (() => void) | undefined
      try {
        if (appliedGraph !== graph) {
          mounted.loadGraph(graph)
          appliedGraph = graph
        }
        layout = createLayout?.()
        const job = layout
          ? mounted.startLayout(layout, { fitToView: true })
          : createLayout === undefined
            ? startInitialLayout(mounted)
            : undefined
        if (job) {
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
</script>

<div
  bind:this={surface}
  role="region"
  aria-label={props.ariaLabel ?? 'Graph'}
  style="width: 100%; height: 100%; min-width: 0; min-height: 0;"
></div>
