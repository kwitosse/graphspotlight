<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphLoading,
    type GraphLoadingOptions,
    type GraphEngine,
    type GraphLoadingHandle
  } from '@graphspotlight/engine'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphLoadingProps } from './props.js'

  const props: GraphLoadingProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let element = $state<HTMLElement>()
  let handle = $state.raw<GraphLoadingHandle | null>(null)

  const options = (): GraphLoadingOptions => ({
    delayMs: props.delayMs,
    cancelAfterMs: props.cancelAfterMs,
    labels: props.labels
  })

  // The control calls functions of the app. What they read is not a dependency
  // of these effects.
  $effect(() => {
    const target = element
    const source = engine
    if (!target || !source) return
    return untrack(() => {
      try {
        const attached = attachGraphLoading(target, source, options())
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
    const next = options()
    const current = handle
    untrack(() => current?.update(next))
  })
</script>

<div class={props.class}>
  <div bind:this={element} style="visibility:hidden">{@render props.children?.()}</div>
</div>
