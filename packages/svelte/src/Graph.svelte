<script lang="ts">
  import { untrack } from 'svelte'
  import { skipInvalidEdges, type RawGraphInput } from '@graphspotlight/core'
  import {
    createNewNodeFollower,
    type GraphNewNodeFollower,
    createGraphEngine,
    createGraphPositionMemory,
    frameInitialGraph,
    startInitialLayout,
    createGraphStructure,
    type GraphCollapseChange,
    type GraphDescriptionHandle,
    type GraphDescriptionOptions,
    type GraphEngine
  } from '@graphspotlight/engine'
  import {
    attachHiddenDescription,
    awaitsFirstLayout,
    cardLayoutOptions,
    cardRules,
    cardTheme,
    cardVisuals,
    createNodeCardHost,
    missingLayersError,
    type NodeCardGroup,
    hasNoPlaces,
    holdView,
    releaseView,
    startDataUpdate,
    centerGraphOnNode,
    createGraphPins,
    createSkippedEdgeReport,
    roomOptions,
    finishLayout,
    isArranging,
    onLayoutFit,
    getGraphLayers,
    reportFailedDataFilters,
    clearViewForGraph,
    updateGraphPresentation,
    updateGraphViewport,
    withGroupBoxes,
    type GraphPresentation
  } from '@graphspotlight/engine/internal'
  import type { GraphDomInputHandle, GraphItemListHandle, SelectionState } from '@graphspotlight/interactions'
  import { attachGraphInput, attachGraphItemList, createGraphInputEvents, createHighlightState, createLongPressEvent, createSelectionState, highlightToInteractionRenderState, resolveGraphInputPolicy, selectionToInteractionRenderState } from '@graphspotlight/interactions/internal'
  import { isSameLayoutConfiguration } from '@graphspotlight/layouts/runtime'
  import type { GraphRenderer, ViewportState } from '@graphspotlight/renderer'
  import { createComponentRenderer, createViewport, exportGraphImage, exportGraphSvg } from '@graphspotlight/renderer/internal'
  import NodeCards from './NodeCards.svelte'
  import { graphHosts, setGraphEngine } from './host.js'
  import type { GraphHandle, GraphProps } from './props.js'

  let { selection = $bindable(), ...props }: GraphProps = $props()
  let surface = $state<HTMLDivElement>()
  let engine = $state.raw<GraphEngine | null>(null)
  let mountedRenderer: GraphRenderer | null = null
  let updateDrawing: ReturnType<typeof createComponentRenderer>['update'] | undefined
  let input = $state.raw<GraphDomInputHandle | null>(null)
  /** The `graph` prop that was handled last. A drag can delay showing it. */
  let appliedGraph: RawGraphInput | undefined
  let applied: GraphPresentation = {}
  let layoutRequest = $state(0)
  let handledLayoutRequest = 0
  let listHandle = $state.raw<GraphItemListHandle | null>(null)
  // Unchanged values must not rerun effects when a parent spreads its props.
  let keptGraph: RawGraphInput | undefined
  const givenGraph = $derived(props.graph)
  const skipsEdges = $derived(props.invalidEdges === 'skip')
  const checked = $derived.by(() => {
    const graph = givenGraph
    // Untracked: a change inside a deep `$state` graph does not load it again.
    return skipsEdges ? untrack(() => skipInvalidEdges(graph)) : { graph, skippedEdges: [] }
  })
  const graph = $derived.by(() => {
    // An app that loads its data again has none for a moment. The graph stays.
    keptGraph = checked.graph ?? keptGraph
    return keptGraph!
  })
  const createLayout = $derived(props.createLayout)
  let previousLayout: GraphProps['layout']
  const layoutProp = $derived.by(() => {
    // An inline layout with the same options is still the same layout.
    if (!isSameLayoutConfiguration(previousLayout, props.layout))
      previousLayout = props.layout
    return previousLayout
  })
  const hasCards = $derived(props.node !== undefined)
  let cards = $state.raw<readonly NodeCardGroup[]>([])
  const cardHost = createNodeCardHost((next) => {
    cards = next
  })
  /** The first layout needs to know how large the cards are. */
  let waitsForCards = $state(false)
  const givenRules = $derived(props.styleRules)
  const styleRules = $derived(hasCards ? cardRules(givenRules) : givenRules)
  const givenVisuals = $derived(props.visuals)
  const visuals = $derived(hasCards ? cardVisuals(givenVisuals) : givenVisuals)
  const viewFilters = $derived(props.viewFilters)
  const viewProjection = $derived(props.viewProjection)
  const groups = $derived(props.groups)
  const itemList = $derived(props.itemList)
  const hasItemList = $derived(props.itemList !== false)
  const rendererFactory = $derived(props.rendererFactory)
  const givenTheme = $derived(props.theme)
  const theme = $derived(hasCards ? cardTheme(givenTheme) : givenTheme)
  const interactionStyles = $derived(props.interactionStyles)
  const interactionStyleMode = $derived(props.interactionStyleMode)
  const highlight = $derived(props.highlight)
  const viewport = $derived(props.viewport)
  // What these props were when the engine took them over.
  let appliedTheme: GraphProps['theme']
  let appliedStyles: readonly unknown[] = []
  let appliedHighlight: GraphProps['highlight']
  const positionMemory = createGraphPositionMemory()
  let run: { cancel(): void; dispose(): void } | undefined
  /** A layout is still running, so the nodes may have no final place. */
  let arranging = false
  /** Set while a new renderer takes over what the old one showed. */
  let restored = false
  let keptViewport: ViewportState | null = null
  /** Set when the graph's own positions decide the first camera. */
  let framing: { readonly pending: boolean } | undefined
  let keptSelection: SelectionState | undefined
  let follower: GraphNewNodeFollower | undefined
  let failed = false
  let attempt = $state(0)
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

  const reportSkippedEdges = createSkippedEdgeReport()
  $effect(() => {
    const { graph, skippedEdges } = checked
    if (graph) untrack(() => reportSkippedEdges(skippedEdges, props.onedgesSkipped))
  })

  const pins = createGraphPins<unknown>((ids) => props.onpinnedNodesChange?.(ids))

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

  const policy = () => withGroupBoxes(resolveGraphInputPolicy(props.interactive), props.groupBackground)
  const preserves = () => props.graphUpdatePolicy === 'preserve'
  const appOwnsCamera = () =>
    props.viewport !== undefined || props.defaultViewport !== undefined
  const awaitsLayout = (graph: RawGraphInput) =>
    (createLayout === undefined ? layoutProp : createLayout) !== null &&
    awaitsFirstLayout(positionMemory, graph)
  const reportUserMove = (viewport: ViewportState) => {
    follower?.pause()
    props.onviewportChange?.(viewport, 'user')
  }

  const presentation = (): GraphPresentation => {
    // svelte-package drops a bare read of the state itself.
    readOwnCollapse()
    return {
      styleRules,
      edgeAnchors: props.edgeAnchors,
      viewProjection,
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

  function showSelection(target: GraphEngine, next: GraphProps['selection']) {
    target.setInteractionState(
      selectionToInteractionRenderState(
        createSelectionState(next),
        target.getInteractionState()
      )
    )
  }

  function select(target: GraphEngine, proposed: SelectionState) {
    const next = createSelectionState(proposed)
    cardHost.nodesSelected(next.selectedNodeIds)
    selection = next
    // An app that binds with a setter can decline the change.
    showSelection(target, selection ?? next)
    props.onselectionChange?.(next)
  }

  function stopLayout() {
    const stopped = run
    run = undefined
    arranging = false
    try {
      stopped?.cancel()
    } finally {
      stopped?.dispose()
    }
  }

  function start(factory: GraphProps['rendererFactory']) {
    if (!surface) return
    let renderer: ReturnType<NonNullable<typeof factory>>
    let mounted: GraphEngine
    const camera = keptViewport
    keptViewport = null
    framing = undefined
    try {
      const { labels } = props
      ;({ renderer, update: updateDrawing } = createComponentRenderer(factory, { labels, visuals }))
      applied = presentation()
      appliedTheme = theme
      appliedStyles = [interactionStyles, interactionStyleMode]
      appliedHighlight = highlight
      mounted = createGraphEngine({
        graph:
          preserves() && !awaitsLayout(graph)
            ? positionMemory.prepare(graph, { groups: applied.viewGroups })
            : graph,
        renderer,
        viewport:
          viewport === undefined
            ? (camera ?? createViewport(props.defaultViewport))
            : createViewport(viewport),
        theme,
        interaction: highlightToInteractionRenderState(
          createHighlightState(highlight),
          selectionToInteractionRenderState(
            createSelectionState(
              selection ?? keptSelection ?? props.defaultSelection
            )
          )
        ),
        interactionStyles,
        interactionStyleMode,
        ...applied,
        ...pins.engineOptions(props)
      })
    } catch (error) {
      failed = true
      report(error)
      return
    }
    failed = false
    keptSelection = undefined
    const ownFollower = (follower = createNewNodeFollower(mounted))
    appliedGraph = graph
    reportFailedDataFilters(mounted, report)
    const detach = attachGraphInput(surface, mounted, renderer, {
      // Without a menu or a listener, a long press stays a click.
      policy: () =>
        props.oncontextMenu || props.onlongPress ? policy() : { ...policy(), longPressMs: 0 },
      get cursorFeedback() {
        return props.cursorFeedback ?? true
      },
      get focusOnPointerDown() {
        return props.focusOnPointerDown
      },
      get highlightNeighbors() {
        return props.highlightNeighbors
      },
      get highlightNeighborsOn() {
        return props.highlightNeighborsOn
      },
      get tooltip() {
        return props.tooltip
      },
      ...(preserves() && { initialGraph: graph }),
      preparePreservedGraph(next, live) {
        positionMemory.capture(live, mounted.getNodeSizes())
        return awaitsLayout(next)
          ? next
          : positionMemory.prepare(next, {
              groups: presentation().viewGroups,
              view: mounted.viewSnapshot(),
              ...roomOptions(mounted, graph, props.makeRoom)
            })
      },
      onDeferredGraphUpdateError: report,
      ...createGraphInputEvents(mounted, {
        onNodeClick: (event) => {
          structure.click(event)
          props.onnodeClick?.(event)
          cardHost.click(event.nodeId)
        },
        onEdgeClick: (event) => {
          props.onedgeClick?.(event)
          cardHost.click(null)
        },
        onCanvasClick: (event) => {
          structure.click(event)
          props.oncanvasClick?.(event)
          cardHost.click(null)
        },
        onHoverChange: (target) => props.onhoverChange?.(target),
        onNodeDragStart: (event) => props.onnodeDragStart?.(event),
        onNodeDrag: (event) => props.onnodeDrag?.(event),
        onNodeDragEnd: (event) => props.onnodeDragEnd?.(event),
        onNodeDragLifecycle: (event) => props.onnodeDragLifecycle?.(event)
      }),
      onContextMenu: (event) => void props.oncontextMenu?.(event),
      onLongPress: (target, input) =>
        props.onlongPress?.(createLongPressEvent(mounted, target, input)),
      onDragGroupReject: (reason) => props.ondragGroupReject?.(reason),
      onPanCancel: (reason) => props.onpanCancel?.(reason),
      onDoubleClickZoomLifecycle: (event) =>
        props.ondoubleClickZoomLifecycle?.(event),
      onRegionChange: (event) => props.onregionChange?.(event),
      onSelectionChange: (selection) => select(mounted, selection),
      get onNodeDoubleClick() {
        return props.onnodeDoubleClick
      },
      onViewportChange: reportUserMove
    })
    onLayoutFit(mounted, (viewport) =>
      props.onviewportChange?.(viewport, 'layout')
    )
    const unsubscribe = mounted.onAny((event) => props.ongraphEvent?.(event))
    const detachPins = pins.attach(mounted)
    let unmountStructure: (() => void) | undefined
    const dispose = () => {
      input = null
      engine = null
      mountedRenderer = null
      restored =
        preserves() &&
        !arranging &&
        !framing?.pending &&
        positionMemory.size > 0
      try {
        stopLayout()
        ownFollower.dispose()
        unmountStructure?.()
        unsubscribe()
        detachPins()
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
        onViewportChange: reportUserMove,
        onSelectionChange: (next) => select(mounted, createSelectionState(next)),
        onError: (error) => report(error)
      })
      unmountStructure = structure.mount(mounted, layers)
      input = detach
      engine = mounted
      mountedRenderer = renderer
      waitsForCards = hasCards && layers !== null
      props.onready?.(mounted)
      // A layout that the app started has the sizes of the cards or needs none.
      if (isArranging(mounted)) waitsForCards = false
    } catch (error) {
      dispose()
      report(error)
      return
    }
    return () => {
      // A new renderer continues where this one stops.
      if (preserves()) {
        positionMemory.capture(mounted.snapshot())
        // Nothing was on screen yet, so the next engine frames the graph.
        keptViewport = framing?.pending ? null : mounted.getViewport()
        const { selectedNodeIds, selectedEdgeIds } =
          mounted.getInteractionState()
        keptSelection = createSelectionState({
          selectedNodeIds,
          selectedEdgeIds
        })
      }
      dispose()
    }
  }

  // Input that the engine rejects at first can be repaired with new props.
  $effect(() => {
    const inputs = [
      graph,
      createLayout,
      layoutProp,
      theme,
      styleRules,
      viewFilters,
      viewProjection,
      groups
    ]
    untrack(() => {
      if (inputs && failed) attempt += 1
    })
  })

  $effect(() => {
    const [factory] = [rendererFactory, attempt]
    return untrack(() => start(factory))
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
          policy,
          onSelectionChange: (selection) => select(mounted, selection),
          onViewportChange: reportUserMove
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

  let descriptionHandle = $state.raw<GraphDescriptionHandle | null>(null)
  const describes = $derived(props.description !== false)
  const describing = (
    given: GraphProps['description']
  ): GraphDescriptionOptions => ({
    onError: (error) => report(error),
    ...(typeof given === 'object' && given)
  })
  $effect(() => {
    const mounted = engine
    if (!mounted || !describes) return
    return untrack(() => {
      const handle = attachHiddenDescription(mounted,
        describing(props.description)
      )
      descriptionHandle = handle
      return () => {
        descriptionHandle = null
        handle()
      }
    })
  })
  $effect(() => {
    const next = describing(props.description)
    const handle = descriptionHandle
    untrack(() => handle?.update(next))
  })

  // The browser reads the touch style before a touch begins.
  $effect(() => {
    input?.syncTouchAction()
    if (policy().hover === false) input?.controller.pointerLeave()
  })

  $effect(() => {
    const mounted = engine
    const inputs = [graph, createLayout, layoutProp, layoutRequest]
    if (mounted && inputs && !waitsForCards) untrack(() => arrange(mounted))
  })

  $effect(() => {
    const mounted = engine
    if (!mounted || !surface || !hasCards) return
    const host = surface
    return untrack(() => {
      const layers = graphHosts.get(mounted)?.layers
      if (!layers) {
        report(missingLayersError('The node snippet'))
        return
      }
      const disconnect = cardHost.connect(mounted, layers, host, (isFirst) => {
        if (isFirst) waitsForCards = false
        // The layout of new data did not know how large its cards are.
        else if (!preserves()) {
          holdView(mounted, props)
          layoutRequest += 1
        }
      })
      return () => {
        waitsForCards = false
        disconnect()
      }
    })
  })

  // A camera that the app controls cannot follow anything.
  const followNewNodes = $derived(
    viewport === undefined && props.followNewNodes
  )
  $effect(() => {
    const options = followNewNodes
    if (engine) untrack(() => follower?.update(options))
  })

  $effect(() => {
    const { pinnedNodeIds, pinOnDrag, rerouteOnDrag, makeRoom, overview } =
      props
    untrack(() => {
      try {
        pins.update({
          pinnedNodeIds,
          pinOnDrag,
          rerouteOnDrag,
          makeRoom,
          overview
        })
      } catch (error) {
        report(error)
      }
    })
  })

  // A drawn frame also updates the highlight that follows the selection.
  let appliedNeighbors = untrack(() => neighborsFollow())
  function neighborsFollow() {
    return `${props.highlightNeighbors} ${props.highlightNeighborsOn}`
  }
  $effect(() => {
    const next = neighborsFollow()
    if (next === appliedNeighbors) return
    appliedNeighbors = next
    untrack(() => engine?.invalidateRender())
  })

  let arrangedEngine: GraphEngine | undefined
  let arrangedLayout: readonly unknown[] = []

  /** Shows a new graph or layout, and arranges the nodes where that needs it. */
  function arrange(mounted: GraphEngine) {
    const first = arrangedEngine !== mounted
    const layoutChanged =
      arrangedLayout[0] !== createLayout || arrangedLayout[1] !== layoutProp
    const requested = layoutRequest !== handledLayoutRequest
    const settled = first && restored
    let update: ReturnType<typeof startDataUpdate> | undefined
    if (layoutChanged) releaseView(mounted)
    else if (!first && appliedGraph !== graph)
      update = startDataUpdate(mounted, graph, props, (createLayout ?? layoutProp) != null)
    const preserve = update ? update === 'places' : preserves()
    let needsLayout = !preserve || (first && !settled) || layoutChanged || requested
    // The positions of an old layout are no reason to keep them.
    const anew =
      !first &&
      layoutChanged &&
      hasNoPlaces(graph)
    let layout: ReturnType<NonNullable<GraphProps['createLayout']>> | undefined
    try {
      if (appliedGraph !== graph) {
        applied = clearViewForGraph(mounted, applied, presentation(), graph)
        if (preserve) {
          positionMemory.capture(mounted.snapshot())
          if (awaitsLayout(graph)) needsLayout = true
          if (input?.updateGraph(graph) === 'applied' && arranging)
            needsLayout = true
        } else {
          // The dragged node can be gone or somewhere else.
          input?.controller.pointerCancel(undefined, 'graph-updated')
          mounted.loadGraph(graph)
          rearrange = false
        }
        appliedGraph = graph
        if (updatePresentation(mounted)) needsLayout = true
        structure.takeCollapseChange()
        collapse = undefined
      }
      // A rejected graph skips this, so that the next one makes up for it.
      arrangedEngine = mounted
      arrangedLayout = [createLayout, layoutProp]
      handledLayoutRequest = layoutRequest
      restored = false
      if (!needsLayout) return
      // A layout that the app started in onready replaces the `layout` prop.
      if (first && isArranging(mounted)) return
      stopLayout()
      const change = collapse
      collapse = undefined
      const { fitToView, ...layoutOptions } = {
        ...(hasCards && cardLayoutOptions(appOwnsCamera())),
        ...props.layoutOptions
      }
      const fit =
        props.fitToViewOnLayout ?? fitToView ?? (appOwnsCamera() ? false : undefined)
      layout = createLayout?.()
      const chosen = layout ?? (createLayout === undefined ? layoutProp : null)
      let current = true
      const own = {
        cancel() {
          current = false
        },
        dispose: () => layout?.dispose?.()
      }
      run = own
      let finished: Promise<unknown> | undefined
      if (chosen) {
        rearrange = false
        finished = finishLayout(
          mounted,
          () => {
            const job = mounted.startLayout(chosen, {
              ...layoutOptions,
              fitToView: change?.hasAnchor ? false : (fit ?? true)
            })
            own.cancel = () => {
              current = false
              job.cancel()
            }
            return job.finished
          },
          () => current,
          {
            ...layoutOptions,
            ...(fit !== undefined && { fitToView: fit })
          }
        )
      } else if (chosen === undefined) {
        const job = startInitialLayout(mounted, {
          ...layoutOptions,
          rearrange: rearrange || anew,
          ...(fit !== undefined && { fitToView: fit })
        })
        if (job) {
          rearrange = true
          finished = job.finished
          own.cancel = () => {
            current = false
            job.cancel()
          }
        }
      }
      if (finished) {
        arranging = true
        void finished
          .then(() => {
            const viewport = current && change?.restoreAnchor()
            if (viewport) props.onviewportChange?.(viewport, 'layout')
          })
          .catch((error: unknown) => {
            if (current) report(error)
          })
          .finally(() => {
            if (current) arranging = false
          })
      } else if (
        update !== 'view' &&
        !appOwnsCamera() &&
        ((first && preserve) ||
          (!requested && mounted.snapshot().nodes.some(({ position }) => position)))
      ) {
        // Waits while the graph is empty or has no size, for example in a
        // hidden tab.
        framing = frameInitialGraph(mounted, { fitToView: fit ?? true })
      }
    } catch (error) {
      report(error)
    }
  }

  $effect(() => {
    const { labels } = props
    const drawn = visuals
    // Also notices a change inside a reactive `labels` object.
    if (!engine || JSON.stringify(labels) === null) return
    untrack(() => {
      try {
        updateDrawing?.({ labels, visuals: drawn })
      } catch (error) {
        report(error)
      }
    })
  })

  $effect(() => {
    const mounted = engine
    const next = theme
    if (!mounted || next === appliedTheme) return
    untrack(() => {
      appliedTheme = next
      try {
        // A running layout may have measured the old node sizes.
        if (mounted.setTheme(next) && arranging) layoutRequest += 1
      } catch (error) {
        report(error)
      }
    })
  })

  $effect(() => {
    const mounted = engine
    const next = [interactionStyles, interactionStyleMode] as const
    if (!mounted || next.every((value, i) => value === appliedStyles[i])) return
    untrack(() => {
      appliedStyles = next
      try {
        mounted.setInteractionStyles(next[0] ?? {}, next[1])
      } catch (error) {
        report(error)
      }
    })
  })

  // These copies also notice when the app changes a reactive object in place.
  $effect(() => {
    const next = selection && createSelectionState(selection)
    const mounted = engine
    if (mounted && next) untrack(() => showSelection(mounted, next))
  })

  $effect(() => {
    const next = createHighlightState(highlight)
    const mounted = engine
    if (!mounted || (!highlight && !appliedHighlight)) return
    untrack(() => {
      appliedHighlight = highlight
      mounted.setInteractionState(
        highlightToInteractionRenderState(next, mounted.getInteractionState())
      )
    })
  })

  // After the highlight of the app, because the path of a row replaces it.
  $effect(() => {
    if (!hasCards || !engine) return
    const { selectedRow, interactive } = props
    const { shape = 'line' } = givenTheme?.edge ?? {}
    const { selection: selectable = true } = resolveGraphInputPolicy(interactive)
    const shown = createHighlightState(highlight)
    untrack(() =>
      cardHost.updateRows({
        selectedRow,
        onSelectedRowChange: (row, path) =>
          props.onselectedRowChange?.(row, path),
        highlight: shown,
        isCurved: shape !== 'line',
        selectable,
        onReveal: reportUserMove
      })
    )
  })

  $effect(() => {
    const next = viewport && {
      ...viewport,
      ...(viewport.center && { center: { ...viewport.center } })
    }
    const mounted = engine
    if (!mounted || !next) return
    untrack(() => {
      try {
        const changed = updateGraphViewport(mounted, next)
        if (changed) props.onviewportChange?.(changed, 'app')
      } catch (error) {
        report(error)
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
      if (change && (createLayout ?? layoutProp)) collapse = change
      if (needsLayout || collapse) layoutRequest += 1
    })
  })

  export const getEngine: GraphHandle['getEngine'] = () => engine

  export const centerOnNode: GraphHandle['centerOnNode'] = (nodeId, options) =>
    engine !== null &&
    centerGraphOnNode(engine, nodeId, options, (viewport) =>
      props.onviewportChange?.(viewport, 'app')
    )

  export const exportImage: GraphHandle['exportImage'] = (options) =>
    mountedRenderer && exportGraphImage(mountedRenderer, options)

  export const exportSvg: GraphHandle['exportSvg'] = (options) =>
    mountedRenderer && exportGraphSvg(mountedRenderer, options)

  export const fitToView: GraphHandle['fitToView'] = (options) => {
    const viewport = engine?.fitToView(options) ?? null
    if (viewport) props.onviewportChange?.(viewport, 'app')
    return viewport
  }
</script>

<!-- Without the item list, the menu keys need a tab stop of their own. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  bind:this={surface}
  role="region"
  aria-label={props.ariaLabel ?? 'Graph'}
  tabindex={!hasItemList && props.oncontextMenu ? 0 : -1}
  style="position: relative; width: 100%; height: 100%; min-width: 0; min-height: 0;"
>{#if props.node}<NodeCards host={cardHost} groups={cards} content={props.node} />{/if}{@render props.children?.()}</div>
