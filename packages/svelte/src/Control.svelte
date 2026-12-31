<script lang="ts" generics="Options extends object, Attached extends ControlHandle<Options>">
  import { untrack } from 'svelte'
  import type { GraphEngine, GraphItemControlOptions } from '@graphspotlight/engine'
  import type { ControlHandle } from '@graphspotlight/engine/internal'
  import { readOptions, type ControlProps } from './control.js'
  import type { GraphPanelPosition } from './props.js'
  import GraphPanel from './GraphPanel.svelte'
  import { getGraphEngine, graphHosts } from './host.js'

  const { props, attach, place, adapt, hidden, content }: ControlProps<Options, Attached> = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let element = $state<HTMLElement>()
  let handle = $state.raw<Attached | null>(null)

  /** What the graph around a control does with its reports. */
  const reportsOf = (source: GraphEngine): Required<GraphItemControlOptions> & { onError(error: unknown): void } => ({
    onViewportChange: (viewport) => graphHosts.get(source)?.onViewportChange(viewport),
    onSelectionChange: (selection) => graphHosts.get(source)?.onSelectionChange(selection),
    onError: (error) => graphHosts.get(source)?.onError(error)
  })
  const options = (source: GraphEngine): Options => {
    const own = readOptions(props) as Options
    return { ...(adapt ? adapt(own) : own), ...reportsOf(source) }
  }

  // The control calls functions of the app. What they read is not a dependency
  // of these effects.
  $effect(() => {
    const source = engine
    const target = element
    if (!source || (!target && place.kind !== 'none')) return
    return untrack(() => {
      try {
        const attached = attach(target!, source, options(source))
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

  export function current(): Attached | null {
    return handle
  }

  /** The panel for a control in a corner, or null where the app places it. */
  const panel = $derived.by(() => {
    if (place.kind !== 'corner') return null
    const position = props.position ?? place.corner
    if (!place.always && (position === 'static' || props.engine !== undefined)) return null
    const isCentered = position === 'top' || position === 'bottom'
    return {
      position: (isCentered ? `${position}-left` : position) as GraphPanelPosition,
      style: `${place.style ?? ''}${isCentered ? 'right:12px;width:fit-content;margin:0 auto;' : ''}`
    }
  })
</script>

{#snippet inner()}
  <div bind:this={element} style={hidden}>{@render content?.()}</div>
{/snippet}

{#if panel}
  <GraphPanel position={panel.position} class={props.class} style="{panel.style}{props.style ?? ''}">
    {@render inner()}
  </GraphPanel>
{:else if place.kind !== 'none'}
  <div class={props.class} style="{place.kind === 'element' ? (place.style ?? '') : ''}{props.style ?? ''}">{@render inner()}</div>
{/if}
