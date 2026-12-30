<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphHistory,
    type GraphEngine,
    type GraphHistoryHandle,
    type GraphHistoryOptions,
    type GraphHistoryState
  } from '@graphspotlight/engine'
  import { LIST_PANEL_Z_INDEX } from '@graphspotlight/engine/internal'
  import GraphPanel from './GraphPanel.svelte'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphHistoryProps } from './props.js'

  const props: GraphHistoryProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let element = $state<HTMLElement>()
  let handle = $state.raw<GraphHistoryHandle | null>(null)

  const options = (source: GraphEngine): GraphHistoryOptions => ({
    parts: props.parts,
    maxSteps: props.maxSteps,
    keys: props.keys,
    defaultState: props.defaultState,
    labels: props.labels,
    onHistoryChange: (state) => props.onhistoryChange?.(state),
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
        const attached = attachGraphHistory(target, source, options(source))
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

  export function back(): boolean {
    return handle?.back() ?? false
  }
  export function forward(): boolean {
    return handle?.forward() ?? false
  }
  export function goTo(index: number): boolean {
    return handle?.goTo(index) ?? false
  }
  export function getState(): GraphHistoryState | null {
    return handle?.getState() ?? null
  }
  export function setState(state: GraphHistoryState): void {
    handle?.setState(state)
  }
  export function clear(): void {
    handle?.clear()
  }
</script>

{#if props.position === 'static' || props.engine !== undefined}
  <div class={props.class} style={props.style}><div bind:this={element}></div></div>
{:else if props.position === undefined || props.position === 'top'}
  <!-- An open list covers the details. -->
  <GraphPanel
    position="top-left"
    class={props.class}
    style="z-index:{LIST_PANEL_Z_INDEX};right:12px;width:fit-content;margin:0 auto;{props.style ?? ''}"
  >
    <div bind:this={element}></div>
  </GraphPanel>
{:else}
  <GraphPanel position={props.position} class={props.class} style="z-index:{LIST_PANEL_Z_INDEX};{props.style ?? ''}">
    <div bind:this={element}></div>
  </GraphPanel>
{/if}
