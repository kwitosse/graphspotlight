<script lang="ts">
  import { untrack } from 'svelte'
  import type { GraphEdgeContentHandle, GraphEdgeLineItem, GraphEdgeLineOptions } from '@graphspotlight/engine'
  import {
    LINE_AREA_STYLE,
    LINE_LAYER_STYLE,
    createEdgeLineHost,
    type EdgeLineEntry
  } from '@graphspotlight/engine/internal'
  import EdgeLineItem from './EdgeLineItem.svelte'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphEdgeLineProps } from './props.js'

  const props: GraphEdgeLineProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let layer = $state<SVGSVGElement>()
  let handle = $state.raw<GraphEdgeContentHandle<GraphEdgeLineOptions> | null>(null)
  let entries = $state.raw<readonly EdgeLineEntry[]>([])
  const host = createEdgeLineHost((next) => {
    entries = next
  })

  const options = (): GraphEdgeLineOptions => ({
    when: props.when,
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

<div style={LINE_AREA_STYLE} aria-hidden="true">
  <svg bind:this={layer} style={LINE_LAYER_STYLE}>
    {#each entries as entry (entry.key)}
      <EdgeLineItem {host} {entry} content={props.children} />
    {/each}
  </svg>
</div>
