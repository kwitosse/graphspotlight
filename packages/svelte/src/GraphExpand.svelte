<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphExpand,
    type GraphEngine,
    type GraphExpandHandle,
    type GraphExpandOptions
  } from '@graphspotlight/engine'
  import type { GraphId } from '@graphspotlight/core'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphExpandProps } from './props.js'

  const props: GraphExpandProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let handle = $state.raw<GraphExpandHandle | null>(null)

  const options = (source: GraphEngine): GraphExpandOptions => ({
    load: props.load,
    neighborCount: props.neighborCount,
    pageSize: props.pageSize,
    buttons: props.buttons,
    doubleClick: props.doubleClick,
    fitToView: props.fitToView,
    makeRoom: props.makeRoom,
    defaultOpened: props.defaultOpened,
    labels: props.labels,
    onOpenedChange: (nodeIds) => props.onopenedChange?.(nodeIds),
    ...reportsOf(source)
  })

  // The control calls functions of the app. What they read is not a dependency
  // of these effects.
  $effect(() => {
    const source = engine
    if (!source) return
    return untrack(() => {
      try {
        const attached = attachGraphExpand(source, options(source))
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

  export function open(nodeId: GraphId): void {
    handle?.open(nodeId)
  }
  export function close(nodeId: GraphId): void {
    handle?.close(nodeId)
  }
  export function getOpened(): readonly GraphId[] {
    return handle?.getOpened() ?? []
  }
</script>
