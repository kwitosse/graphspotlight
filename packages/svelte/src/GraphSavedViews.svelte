<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphSavedViews,
    type GraphEngine,
    type GraphNamedView,
    type GraphSavedViewsHandle,
    type GraphSavedViewsOptions
  } from '@graphspotlight/engine'
  import { LIST_PANEL_Z_INDEX } from '@graphspotlight/engine/internal'
  import GraphPanel from './GraphPanel.svelte'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphSavedViewsProps } from './props.js'

  const props: GraphSavedViewsProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let element = $state<HTMLElement>()
  let handle = $state.raw<GraphSavedViewsHandle | null>(null)

  const options = (source: GraphEngine): GraphSavedViewsOptions => ({
    defaultViews: props.defaultViews,
    defaultViewId: props.defaultViewId,
    defaultOpen: props.defaultOpen,
    readOnly: props.readOnly,
    positions: props.positions,
    labels: props.labels,
    onViewsChange: (views) => props.onviewsChange?.(views),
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
        const attached = attachGraphSavedViews(target, source, options(source))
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

  export function save(name?: string): GraphNamedView | null {
    return handle?.save(name) ?? null
  }
  export function open(id: string): boolean {
    return handle?.open(id) ?? false
  }
  export function getViews(): readonly GraphNamedView[] {
    return handle?.getViews() ?? []
  }
  export function setViews(views: readonly GraphNamedView[]): void {
    handle?.setViews(views)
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
