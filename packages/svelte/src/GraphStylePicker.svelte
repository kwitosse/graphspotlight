<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphStylePicker,
    type GraphStylePickerOptions,
    type GraphEngine,
    type GraphStyleChoice,
    type GraphStylePickerHandle
  } from '@graphspotlight/engine'
  import { PANEL_MAX_HEIGHT } from '@graphspotlight/engine/internal'
  import GraphPanel from './GraphPanel.svelte'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphStylePickerProps } from './props.js'

  const props: GraphStylePickerProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let element = $state<HTMLElement>()
  let handle = $state.raw<GraphStylePickerHandle | null>(null)

  const options = (source: GraphEngine): GraphStylePickerOptions => ({
    fields: props.fields,
    connections: props.connections,
    defaultColorBy: props.defaultColorBy,
    defaultSizeBy: props.defaultSizeBy,
    colors: props.colors,
    gradient: props.gradient,
    labels: props.labels,
    onChoiceChange: (choice) => props.onchoiceChange?.(choice),
    ...reportsOf(source)
  })

  // The control calls functions of the app. What they read is not a dependency
  // of these effects.
  $effect(() => {
    const target = element
    const source = engine
    if (!target || !source) return
    return untrack(() => {
      try {
        const attached = attachGraphStylePicker(target, source, options(source))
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
    const next = options(engine)
    const current = handle
    untrack(() => current?.update(next))
  })

  export function getChoice(): GraphStyleChoice {
    return handle?.getChoice() ?? { colorBy: null, sizeBy: null }
  }
  export function setChoice(choice: Partial<GraphStyleChoice>): void {
    handle?.setChoice(choice)
  }
</script>

{#if props.position === 'static' || props.engine !== undefined}
  <div class={props.class} style={props.style}><div bind:this={element}></div></div>
{:else}
  <!-- A long legend scrolls inside the graph. -->
  <GraphPanel
    position={props.position ?? 'top-right'}
    class={props.class}
    style="display:flex;max-height:{PANEL_MAX_HEIGHT};{props.style ?? ''}"
  >
    <div bind:this={element}></div>
  </GraphPanel>
{/if}
