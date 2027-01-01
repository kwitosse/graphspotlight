<script lang="ts">
  import { attachGraphToolbar, type GraphItem, type GraphToolbarOptions } from '@graphspotlight/engine'
  import Control from './Control.svelte'
  import type { GraphToolbarProps } from './props.js'

  const props: GraphToolbarProps = $props()
  let items = $state.raw<readonly GraphItem[]>([])

  const adapt = (options: GraphToolbarOptions): GraphToolbarOptions => ({
    ...options,
    onItemsChange: (next) => {
      items = next
      options.onItemsChange?.(next)
    }
  })
</script>

<!-- Hidden until there are items. -->
<Control {props} attach={attachGraphToolbar} {adapt} place={{ kind: 'element' }} hidden="display:none">
  {#snippet content()}
    <div style="display:contents">{#if items.length > 0}{@render props.children?.(items)}{/if}</div>
  {/snippet}
</Control>
