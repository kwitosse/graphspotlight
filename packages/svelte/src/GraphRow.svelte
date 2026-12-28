<script lang="ts">
  import { untrack } from 'svelte'
  import { attachGraphRow, type AttachedGraphRow } from '@graphspotlight/engine/internal'
  import type { GraphRowProps } from './props.js'

  const { id, selectable = true, children, ...rest }: GraphRowProps = $props()
  let element = $state<HTMLElement>()
  let row = $state.raw<AttachedGraphRow | null>(null)

  $effect(() => {
    const target = element
    if (!target) return
    return untrack(() => {
      const attached = attachGraphRow(target, { id, selectable })
      row = attached
      return () => {
        row = null
        attached.dispose()
      }
    })
  })
  $effect(() => row?.update({ id, selectable }))
</script>

<div {...rest} bind:this={element}>{@render children?.()}</div>
