<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphLayoutPicker,
    type GraphEngine,
    type GraphLayoutPickerHandle,
    type GraphLayoutPickerOptions
  } from '@graphspotlight/engine'
  import { LIST_PANEL_Z_INDEX } from '@graphspotlight/engine/internal'
  import GraphPanel from './GraphPanel.svelte'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphLayoutPickerProps } from './props.js'

  const props: GraphLayoutPickerProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let element = $state<HTMLElement>()
  let handle = $state.raw<GraphLayoutPickerHandle | null>(null)

  const options = (source: GraphEngine): GraphLayoutPickerOptions => ({
    layouts: props.layouts,
    defaultChoice: props.defaultChoice,
    defaultOpen: props.defaultOpen,
    layoutOptions: props.layoutOptions,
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
        const attached = attachGraphLayoutPicker(target, source, options(source))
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

  export function getChoice(): string | null {
    return handle?.getChoice() ?? null
  }
  export function setChoice(choice: string | null): Promise<void> {
    return handle?.setChoice(choice) ?? Promise.resolve()
  }
</script>

{#if props.position === 'static' || props.engine !== undefined}
  <div class={props.class} style={props.style}><div bind:this={element}></div></div>
{:else}
  <!-- An open list covers the details. -->
  <GraphPanel position={props.position ?? 'top-left'} class={props.class} style="z-index:{LIST_PANEL_Z_INDEX};{props.style ?? ''}">
    <div bind:this={element}></div>
  </GraphPanel>
{/if}
