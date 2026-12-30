<script lang="ts">
  import { PANEL_BOTTOM, PANEL_TOP, placePanel } from '@graphspotlight/engine/internal'
  import { getGraphEngine } from './host.js'
  import type { GraphPanelProps } from './props.js'

  const props: GraphPanelProps = $props()
  const position = $derived(props.position ?? 'top-left')
  const atTop = $derived(position.startsWith('top'))
  // A timeline and other panels in the same corner move it further in.
  const style = $derived(
    `position:absolute;z-index:100;${atTop ? `top:${PANEL_TOP}` : `bottom:${PANEL_BOTTOM}`};${position.endsWith('left') ? 'left' : 'right'}:12px;${props.style ?? ''}`
  )
  const surrounding = getGraphEngine()
  let element: HTMLElement

  $effect(() => {
    // A new style takes away what the stack has set.
    void style
    const edge = atTop ? 'top' : 'bottom'
    return placePanel(element, () => edge, surrounding.current)
  })
</script>

<!-- Above the layers of the renderer. -->
<div bind:this={element} class={props.class} {style}>
  {@render props.children?.()}
</div>
