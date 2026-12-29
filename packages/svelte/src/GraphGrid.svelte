<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphGrid,
    type GraphEngine,
    type GraphGridHandle,
    type GraphGridOptions
  } from '@graphspotlight/engine'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphGridProps } from './props.js'

  const props: GraphGridProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let handle = $state.raw<GraphGridHandle | null>(null)

  const options = (): GraphGridOptions => ({
    pattern: props.pattern,
    size: props.size,
    color: props.color,
    opacity: props.opacity,
    thickness: props.thickness
  })

  $effect(() => {
    const source = engine
    if (!source) return
    return untrack(() => {
      try {
        const attached = attachGraphGrid(source, options())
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
    const next = options()
    const current = handle
    untrack(() => current?.update(next))
  })
</script>
