<script lang="ts">
  import { untrack } from 'svelte'
  import type { GraphEdgeContentHandle, GraphEdgeContentOptions } from '@graphspotlight/engine'
  import {
    CARD_AREA_STYLE,
    CARD_LAYER_STYLE,
    createEdgeContentHost,
    type EdgeContentEntry
  } from '@graphspotlight/engine/internal'
  import EdgeContentItem from './EdgeContentItem.svelte'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphEdgeContentProps } from './props.js'

  const props: GraphEdgeContentProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let layer = $state<HTMLElement>()
  let handle = $state.raw<GraphEdgeContentHandle<GraphEdgeContentOptions> | null>(null)
  let entries = $state.raw<readonly EdgeContentEntry[]>([])
  const host = createEdgeContentHost((next) => {
    entries = next
  })

  const options = (): GraphEdgeContentOptions => ({
    when: props.when,
    at: props.at,
    fixedSize: props.fixedSize,
    keepLabel: props.keepLabel,
    minZoom: props.minZoom
  })

  // `when` is a function of the app. What it reads is not a dependency of these
  // effects.
  $effect(() => {
    const target = layer
    const source = engine
    if (!target || !source) return
    return untrack(() => {
      try {
        const attached = host.connect(source as never, target, options())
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
    const next = options()
    const current = handle
    untrack(() => current?.update(next))
  })
</script>

<div style={CARD_AREA_STYLE}>
  <div bind:this={layer} style={CARD_LAYER_STYLE}>
    {#each entries as entry (entry.key)}
      <EdgeContentItem {host} {entry} content={props.children} />
    {/each}
  </div>
</div>
