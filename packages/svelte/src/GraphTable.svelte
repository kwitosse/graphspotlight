<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphTable,
    type GraphEngine,
    type GraphTableHandle,
    type GraphTableOptions
  } from '@graphspotlight/engine'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphTableProps } from './props.js'

  const props: GraphTableProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let element = $state<HTMLElement>()
  let handle = $state.raw<GraphTableHandle | null>(null)

  const options = (source: GraphEngine): GraphTableOptions => ({
    nodeColumns: props.nodeColumns,
    edgeColumns: props.edgeColumns,
    defaultItems: props.defaultItems,
    defaultSort: props.defaultSort,
    zoom: props.zoom,
    openGroups: props.openGroups,
    fileName: props.fileName,
    labels: props.labels,
    ...reportsOf(source)
  })

  // The control calls functions of the app. What they read is not a dependency
  // of these effects.
  $effect(() => {
    const target = element
    const source = engine
    if (!target || !source) return
    return untrack(() => {
      try {
        const attached = attachGraphTable(target, source, options(source))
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
</script>

<div class={props.class} style="height:100%;{props.style ?? ''}"><div bind:this={element}></div></div>
