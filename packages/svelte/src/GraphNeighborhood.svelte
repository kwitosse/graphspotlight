<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphNeighborhood,
    type GraphEngine,
    type GraphNeighborhoodHandle,
    type GraphNeighborhoodOptions
  } from '@graphspotlight/engine'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphNeighborhoodProps } from './props.js'

  const props: GraphNeighborhoodProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let handle = $state.raw<GraphNeighborhoodHandle | null>(null)

  const options = (source: GraphEngine): GraphNeighborhoodOptions => ({
    nodeId: props.nodeId,
    steps: props.steps,
    direction: props.direction,
    others: props.others,
    fitToView: props.fitToView,
    onFocusChange: (focus) => props.onfocusChange?.(focus),
    ...reportsOf(source)
  })

  // The control calls functions of the app. What they read is not a dependency
  // of these effects.
  $effect(() => {
    const source = engine
    if (!source) return
    return untrack(() => {
      try {
        const attached = attachGraphNeighborhood(source, options(source))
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
</script>
