<script lang="ts">
  import type { GraphPanelProps } from './props.js'

  const props: GraphPanelProps = $props()
  const corner = $derived(
    (props.position ?? 'top-left')
      .split('-')
      .map((side) => `${side}:12px;`)
      .join('')
  )
</script>

<!-- Above the layers of the renderer. -->
<div class={props.class} style="position:absolute;z-index:100;{corner}{props.style ?? ''}">
  {@render props.children?.()}
</div>
