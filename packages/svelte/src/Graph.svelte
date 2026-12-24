<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import type { RawGraph } from '@graphspotlight/core'
  import {
    createGraphEngine,
    createGraphStructure,
    frameInitialGraph,
    getGraphLayers,
    startInitialLayout,
    updateGraphPresentation,
    type GraphCollapseChange,
    type GraphEngine,
    type GraphPresentation
  } from '@graphspotlight/engine'
  import {
    attachGraphInput,
    attachGraphItemList,
    type GraphDomInputHandle,
    type GraphItemListHandle,
    createSelectionState,
    selectionToInteractionRenderState,
    type SelectionState
  } from '@graphspotlight/interactions'
  import { CanvasGraphRenderer } from '@graphspotlight/renderer'
  import { graphHosts, setGraphEngine } from './host.js'
  import type { GraphProps } from './props.js'

  const props: GraphProps = $props()
  let surface = $state<HTMLDivElement>()
  let engine = $state.raw<GraphEngine | null>(null)
  let input = $state.raw<GraphDomInputHandle | null>(null)
  let appliedGraph: RawGraph | undefined
  let applied: GraphPresentation = {}
  let layoutRequest = $state(0)
  let handledLayoutRequest = 0
  let listHandle = $state.raw<GraphItemListHandle | null>(null)
  // Unchanged values must not rerun effects when a parent spreads its props.
  const graph = $derived(props.graph)
  const createLayout = $derived(props.createLayout)
  const itemList = $derived(props.itemList)
  const hasItemList = $derived(props.itemList !== false)
  // The initial layout placed the nodes, so it may place revealed ones too.
  let rearrange = false
  // Changes when someone opens or closes a group or branch of its own.
  let ownCollapse = $state(0)
  const readOwnCollapse = () => ownCollapse
  /** The next layout keeps the node in place whose branch was pressed. */
  let collapse: GraphCollapseChange | undefined
  function report(error: unknown) {
    if (props.onerror) props.onerror(error)
    else console.error(error)
  }

  const structure = createGraphStructure({
    onChange: () => (ownCollapse += 1),
    onCollapsedGroupsChange: (ids) => props.oncollapsedGroupsChange?.(ids),
    onCollapsedNodesChange: (ids) => props.oncollapsedNodesChange?.(ids),
    onError: (error) => report(error)
  })

  setGraphEngine({
    get current() {
      return engine
    }
  })

  const presentation = (): GraphPresentation => {
    // svelte-package drops a bare read of the state itself.
    readOwnCollapse()
    return {
      styleRules: props.styleRules,
      edgeAnchors: props.edgeAnchors,
      ...structure.update(props)
    }
  }

  function updatePresentation(mounted: GraphEngine): boolean {
    const previous = applied
    applied = presentation()
    const result = updateGraphPresentation(mounted, previous, applied)
    for (const error of result.errors) report(error)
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
      report(error)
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
    let unmountStructure: (() => void) | undefined
    const dispose = () => {
      input = null
      engine = null
      try {
        unmountStructure?.()
        unsubscribe()
        detach()
      } finally {
        mounted.destroy()
      }
    }
    try {
      mounted.mount(surface)
      const layers = getGraphLayers(renderer)
      graphHosts.set(mounted, {
        layers,
        onViewportChange: (viewport) => props.onviewportChange?.(viewport),
        onError: (error) => report(error)
      })
      unmountStructure = structure.mount(mounted, layers)
      input = detach
      engine = mounted
      props.onready?.(mounted)
    } catch (error) {
      dispose()
      report(error)
    }
    return dispose
  })

  $effect(() => {
    const mounted = engine
    if (!mounted || !surface || !hasItemList) return
    const host = surface
    return untrack(() => {
      const handle = attachGraphItemList(
        host,
        mounted,
        {
          policy: () => props.interactive ?? {},
          onSelectionChange: (selection) => select(mounted, selection),
          onViewportChange: (viewport) => props.onviewportChange?.(viewport)
        },
        itemList
      )
      listHandle = handle
      return () => {
        listHandle = null
        handle()
      }
    })
  })

  // New texts must not replace the list, which can have the focus.
  // The help text also depends on what input is allowed. svelte-package drops a
  // bare read, so the policy needs a real use.
  $effect(() => {
    if (props.interactive !== null) listHandle?.update(itemList)
  })

  // The browser reads the touch style before a touch begins.
  $effect(() => input?.syncTouchAction())

  $effect(() => {
    const mounted = engine
    const inputs = { graph, createLayout }
    const request = layoutRequest
    if (!mounted) return
    return untrack(() => {
      const { graph, createLayout } = inputs
      const onlyPresentationChanged = request !== handledLayoutRequest
      handledLayoutRequest = request
      let active = true
      let layout: ReturnType<NonNullable<GraphProps['createLayout']>> | undefined
      let cancel: (() => void) | undefined
      try {
        if (appliedGraph !== graph) {
          if (applied.viewFilters !== presentation().viewFilters) {
            // Never run the old filters on the new graph, or the reverse.
            mounted.setViewFilters([])
            applied = { ...applied, viewFilters: undefined }
          }
          // The dragged node can be gone or somewhere else.
          input?.controller.pointerCancel(undefined, 'graph-updated')
          mounted.loadGraph(graph)
          appliedGraph = graph
          rearrange = false
          updatePresentation(mounted)
          structure.takeCollapseChange()
          collapse = undefined
        }
        const change = collapse
        collapse = undefined
        layout = createLayout?.()
        const job = layout
          ? mounted.startLayout(layout, {
              fitToView: change?.hasAnchor ? false : (props.fitToViewOnLayout ?? true)
            })
          : createLayout === undefined
            ? startInitialLayout(mounted, {
                rearrange,
                ...(props.fitToViewOnLayout !== undefined && {
                  fitToView: props.fitToViewOnLayout
                })
              })
            : undefined
        if (job) {
          rearrange = createLayout === undefined
          cancel = job.cancel
          void job.finished
            .then(() => {
              const viewport = active && change?.restoreAnchor()
              if (viewport) props.onviewportChange?.(viewport)
            })
            .catch((error: unknown) => {
              if (active) report(error)
            })
        } else if (
          !onlyPresentationChanged &&
          mounted.snapshot().nodes.some(({ position }) => position)
        ) {
          // Waits while the graph has no size, for example in a hidden tab.
          frameInitialGraph(mounted, { fitToView: props.fitToViewOnLayout ?? true })
        }
      } catch (error) {
        report(error)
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
      const needsLayout = updatePresentation(mounted)
      const change = structure.takeCollapseChange()
      // A tree that got smaller or larger is arranged again by its own layout.
      if (change && createLayout) collapse = change
      if (needsLayout || collapse) layoutRequest += 1
    })
  })
</script>

<div
  bind:this={surface}
  role="region"
  aria-label={props.ariaLabel ?? 'Graph'}
  style="position: relative; width: 100%; height: 100%; min-width: 0; min-height: 0;"
>{@render props.children?.()}</div>
