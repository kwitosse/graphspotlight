<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphGroupPicker,
    type GraphGroupPickerOptions,
    type GraphEngine,
    type GraphGroupingChoice,
    type GraphGroupPickerHandle
  } from '@graphspotlight/engine'
  import { NO_GROUPING } from '@graphspotlight/engine/internal'
  import GraphPanel from './GraphPanel.svelte'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphGroupPickerProps } from './props.js'

  const props: GraphGroupPickerProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let element = $state<HTMLElement>()
  let handle = $state.raw<GraphGroupPickerHandle | null>(null)

  const options = (source: GraphEngine): GraphGroupPickerOptions => ({
    fields: props.fields,
    defaultGrouping: props.defaultGrouping,
    labels: props.labels,
    onGroupingChange: (grouping) => props.ongroupingChange?.(grouping),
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
        const attached = attachGraphGroupPicker(target, source, options(source))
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

  export function getGrouping(): GraphGroupingChoice {
    return handle?.getGrouping() ?? NO_GROUPING
  }
  export function setGrouping(grouping: Partial<GraphGroupingChoice>): void {
    handle?.setGrouping(grouping)
  }
</script>

{#if props.position === 'static' || props.engine !== undefined}
  <div class={props.class} style={props.style}><div bind:this={element}></div></div>
{:else}
  <GraphPanel
    position={props.position ?? 'top-left'}
    class={props.class}
    style={props.style}
  >
    <div bind:this={element}></div>
  </GraphPanel>
{/if}
