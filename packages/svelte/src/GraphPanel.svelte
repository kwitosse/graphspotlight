<script lang="ts">
  import type { GraphPanelProps } from './props.js'

  const props: GraphPanelProps = $props()
  const corner = $derived(
    (props.position ?? 'top-left')
      .split('-')
      // A timeline at the bottom of the graph moves the panels up.
      .map((side) =>
        side === 'bottom'
          ? 'bottom:calc(12px + var(--graphspotlight-bottom, 0px));'
          : `${side}:12px;`
      )
      .join('')
  )
</script>

<!-- Above the layers of the renderer. -->
<div class={props.class} style="position:absolute;z-index:100;{corner}{props.style ?? ''}">
  {@render props.children?.()}
</div>
