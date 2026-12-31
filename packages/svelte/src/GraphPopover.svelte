<script lang="ts">
  import { attachGraphPopover, type GraphPopoverOptions, type GraphItem } from '@graphspotlight/engine'
  import Control from './Control.svelte'
  import type { GraphPopoverProps } from './props.js'

  const props: GraphPopoverProps = $props()
  let item = $state.raw<GraphItem | null>(null)

  const adapt = (options: GraphPopoverOptions): GraphPopoverOptions => ({
    ...options,
    fields: options.fields ?? props.children === undefined,
    onItemChange: (next) => {
      item = next
      options.onItemChange?.(next)
    }
  })
</script>

<!-- Hidden until there is an item. -->
<Control {props} attach={attachGraphPopover} {adapt} place={{ kind: 'element' }} hidden="display:none">
  {#snippet content()}
    <div>{#if item}{@render props.children?.(item)}{/if}</div>
  {/snippet}
</Control>
