<script lang="ts">
  import { flushSync, untrack } from 'svelte'
  import {
    attachGraphContextMenu,
    type GraphContextMenuOptions,
    type GraphEngine,
    type GraphContextMenuHandle,
    type GraphMenuTarget
  } from '@graphspotlight/engine'
  import { isEmptyElement } from '@graphspotlight/engine/internal'
  import type { GraphItemRef } from '@graphspotlight/renderer'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphContextMenuProps } from './props.js'

  const props: GraphContextMenuProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let handle = $state.raw<GraphContextMenuHandle | null>(null)
  let target = $state.raw<GraphMenuTarget | null>(null)
  let content = $state<HTMLElement>()

  function draw(next: GraphMenuTarget): HTMLElement | null {
    target = next
    // The menu needs to know at once whether there is any content.
    flushSync()
    if (content && !isEmptyElement(content)) return content
    target = null
    return null
  }

  const options = (source: GraphEngine): GraphContextMenuOptions => ({
    items: props.items,
    labels: props.labels,
    content: props.children && draw,
    onOpenChange: (next) => {
      if (next === null) target = null
      props.onopenChange?.(next)
    },
    ...reportsOf(source)
  })

  // The control calls functions of the app. What they read is not a dependency
  // of these effects.
  $effect(() => {
    const source = engine
    if (!source) return
    return untrack(() => {
      try {
        const attached = attachGraphContextMenu(source, options(source))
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

  export function open(item: GraphItemRef | null, anchor?: Element): boolean {
    return handle?.open(item, anchor) ?? false
  }
  export function close(): void {
    handle?.close()
  }
</script>

<!-- The menu takes the inner element in while it is open. -->
<div hidden>
  <div bind:this={content}>{#if target}{@render props.children?.(target, close)}{/if}</div>
</div>

