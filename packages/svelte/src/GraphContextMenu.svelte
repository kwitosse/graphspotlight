<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphContextMenu,
    type GraphContextMenuOptions,
    type GraphEngine,
    type GraphContextMenuHandle
  } from '@graphspotlight/engine'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphContextMenuProps } from './props.js'

  const props: GraphContextMenuProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let handle = $state.raw<GraphContextMenuHandle | null>(null)

  const options = (source: GraphEngine): GraphContextMenuOptions => ({
    items: props.items,
    labels: props.labels,
    ...reportsOf(source)
  })

  // The control calls functions of the app. What they read is not a dependency
  // of these effects.
  $effect(() => {
    const source = engine
    if (!source) return
    return untrack(() => {
      try {
        const attached = attachGraphContextMenu(source, options(source))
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

