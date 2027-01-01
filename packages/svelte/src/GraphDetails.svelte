<script lang="ts">
  import { attachGraphDetails, type GraphDetailsOptions, type GraphItem } from '@graphspotlight/engine'
  import Control from './Control.svelte'
  import type { GraphDetailsProps } from './props.js'

  const props: GraphDetailsProps = $props()
  let item = $state.raw<GraphItem | null>(null)

  const adapt = (options: GraphDetailsOptions): GraphDetailsOptions => ({
    ...options,
    fields: options.fields ?? props.children === undefined,
    onItemChange: (next) => {
      item = next
      options.onItemChange?.(next)
    }
  })

  // Above the other controls. Only the panel itself takes the pointer.
  const style = $derived(
    props.engine === undefined
      ? 'position:absolute;inset:12px 12px calc(12px + var(--graphspotlight-bottom, 0px));z-index:101;display:flex;pointer-events:none;'
      : ''
  )
</script>

<!-- Hidden until there is an item. -->
<Control {props} attach={attachGraphDetails} {adapt} place={{ kind: 'element', style }} hidden="display:none">
  {#snippet content()}
    <div>{#if item}{@render props.children?.(item)}{/if}</div>
  {/snippet}
</Control>
