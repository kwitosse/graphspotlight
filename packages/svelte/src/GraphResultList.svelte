<script lang="ts">
  import { untrack } from 'svelte'
  import type { GraphResultListHandle } from '@graphspotlight/interactions'
  import { attachGraphResultList } from '@graphspotlight/interactions/internal'
  import type { GraphResultListProps } from './props.js'

  const props: GraphResultListProps = $props()
  let element = $state<HTMLElement>()
  let list = $state.raw<GraphResultListHandle | null>(null)
  // Derived, so that a new state does not build the list again. It can have the
  // focus.
  const label = $derived(props.label)
  const canActivate = $derived(props.onactivate !== undefined)

  $effect(() => {
    const target = element
    const name = label
    const activates = canActivate
    if (!target) return
    return untrack(() => {
      const attached = attachGraphResultList(target, {
        ...(name !== undefined && { label: name }),
        ...(activates && {
          onActivate: (item) => props.onactivate?.(item)
        })
      })
      list = attached
      return () => {
        list = null
        attached.dispose()
      }
    })
  })

  // Follows a new state and changes inside a reactive one.
  $effect(() => list?.update(props.state))
</script>

<div bind:this={element} class={props.class} style={props.style}></div>
