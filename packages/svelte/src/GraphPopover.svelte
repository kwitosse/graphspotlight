<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphPopover,
    type GraphPopoverOptions,
    type GraphEngine,
    type GraphItem,
    type GraphPopoverHandle
  } from '@graphspotlight/engine'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphPopoverProps } from './props.js'

  const props: GraphPopoverProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let element = $state<HTMLElement>()
  let handle = $state.raw<GraphPopoverHandle | null>(null)
  let item = $state.raw<GraphItem | null>(null)

  const options = (source: GraphEngine): GraphPopoverOptions => ({
    nodeId: props.nodeId,
    edgeId: props.edgeId,
    side: props.side,
    header: props.header,
    fields: props.fields ?? props.children === undefined,
    labels: props.labels,
    onClose: () => props.onclose?.(),
    onItemChange: (next) => {
      item = next
      props.onitemChange?.(next)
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
        const attached = attachGraphPopover(target, source, options(source))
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
  <!-- Hidden until it has an item. -->
  <div bind:this={element} style="display:none">
    <div>{#if item}{@render props.children?.(item)}{/if}</div>
  </div>
</div>
