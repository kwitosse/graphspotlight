<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphMergedEdges,
    type GraphEngine,
    type GraphMergedEdgesHandle,
    type GraphMergedEdgesOptions
  } from '@graphspotlight/engine'
  import type { GraphId } from '@graphspotlight/core'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphMergedEdgesProps } from './props.js'

  const props: GraphMergedEdgesProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let handle = $state.raw<GraphMergedEdgesHandle | null>(null)

  const options = (source: GraphEngine): GraphMergedEdgesOptions => ({
    by: props.by,
    amount: props.amount,
    label: props.label,
    data: props.data,
    bothWays: props.bothWays,
    minEdges: props.minEdges,
    showAmount: props.showAmount,
    doubleClick: props.doubleClick,
    defaultOpened: props.defaultOpened,
    onOpenedChange: (edgeIds) => props.onopenedChange?.(edgeIds),
    ...reportsOf(source)
  })

  // The control calls functions of the app. What they read is not a dependency
  // of these effects.
  $effect(() => {
    const source = engine
    if (!source) return
    return untrack(() => {
      try {
        const attached = attachGraphMergedEdges(source, options(source))
        handle = attached
        return () => {
          handle = null
          attached()
        }
      } catch (error) {
        reportsOf(source).onError(error)
      }
    })
  })

  $effect(() => {
    if (!engine) return
    const next = options(engine)
    const current = handle
    untrack(() => current?.update(next))
  })

  export function open(edgeId: GraphId): void {
    handle?.open(edgeId)
  }
  export function close(edgeId?: GraphId): void {
    handle?.close(edgeId)
  }
  export function getOpened(): readonly GraphId[] {
    return handle?.getOpened() ?? []
  }
</script>
