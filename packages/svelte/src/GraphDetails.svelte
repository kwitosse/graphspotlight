<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphDetails,
    type GraphDetailsOptions,
    type GraphEngine,
    type GraphItem,
    type GraphDetailsHandle
  } from '@graphspotlight/engine'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphDetailsProps } from './props.js'

  const props: GraphDetailsProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let element = $state<HTMLElement>()
  let handle = $state.raw<GraphDetailsHandle | null>(null)
  const inside = $derived(props.engine === undefined)
  let item = $state.raw<GraphItem | null>(null)

  const options = (source: GraphEngine): GraphDetailsOptions => ({
    position: props.position,
    fields: props.fields ?? props.children === undefined,
    connections: props.connections,
    openGroups: props.openGroups,
    labels: props.labels,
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
        const attached = attachGraphDetails(target, source, options(source))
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

<!-- Above the other controls. Only the panel itself takes the pointer. -->
<div
  class={props.class}
  style="{inside ? 'position:absolute;inset:12px 12px calc(12px + var(--graphspotlight-bottom, 0px));z-index:101;display:flex;pointer-events:none;' : ''}{props.style ?? ''}"
>
  <!-- Hidden until an item is selected. -->
  <div bind:this={element} style="display:none">
    <div>{#if item}{@render props.children?.(item)}{/if}</div>
  </div>
</div>
