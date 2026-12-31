<script lang="ts">
  import { flushSync } from 'svelte'
  import {
    attachGraphContextMenu,
    type GraphContextMenuHandle,
    type GraphContextMenuOptions,
    type GraphEngine,
    type GraphMenuTarget
  } from '@graphspotlight/engine'
  import { forwardMethods, idleContextMenu, isEmptyElement } from '@graphspotlight/engine/internal'
  import Control from './Control.svelte'
  import type { GraphContextMenuProps } from './props.js'

  const props: GraphContextMenuProps = $props()
  let control = $state<{ current(): GraphContextMenuHandle | null }>()
  let target = $state.raw<GraphMenuTarget | null>(null)
  let content = $state<HTMLElement>()
  export const { open, close } = forwardMethods(idleContextMenu, () => control?.current() ?? null)

  function draw(next: GraphMenuTarget): HTMLElement | null {
    target = next
    // The menu needs to know at once whether there is any content.
    flushSync()
    if (content && !isEmptyElement(content)) return content
    target = null
    return null
  }
  const attach = (_element: HTMLElement, engine: GraphEngine, options: GraphContextMenuOptions) =>
    attachGraphContextMenu(engine, options)
  const adapt = (options: GraphContextMenuOptions): GraphContextMenuOptions => ({
    ...options,
    content: props.children && draw,
    onOpenChange: (next) => {
      if (next === null) target = null
      options.onOpenChange?.(next)
    }
  })
</script>

<Control bind:this={control} {props} {attach} {adapt} place={{ kind: 'none' }} />
<!-- The menu takes the inner element in while it is open. -->
<div hidden>
  <div bind:this={content}>{#if target}{@render props.children?.(target, close)}{/if}</div>
</div>
