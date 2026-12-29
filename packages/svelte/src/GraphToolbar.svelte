<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphToolbar,
    type GraphToolbarOptions,
    type GraphEngine,
    type GraphItem,
    type GraphToolbarHandle
  } from '@graphspotlight/engine'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphToolbarProps } from './props.js'

  const props: GraphToolbarProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let element = $state<HTMLElement>()
  let handle = $state.raw<GraphToolbarHandle | null>(null)
  let items = $state.raw<readonly GraphItem[]>([])

  const options = (source: GraphEngine): GraphToolbarOptions => ({
    items: props.items,
    nodeIds: props.nodeIds,
    edgeIds: props.edgeIds,
    side: props.side,
    labels: props.labels,
    onItemsChange: (next) => {
      items = next
      props.onitemsChange?.(next)
    },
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
        const attached = attachGraphToolbar(target, source, options(source))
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

<div class={props.class}>
  <!-- Hidden until there are items. -->
  <div bind:this={element} style="display:none">
    <div style="display:contents">{#if items.length > 0}{@render props.children?.(items)}{/if}</div>
  </div>
</div>
