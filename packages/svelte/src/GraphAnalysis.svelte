<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphAnalysis,
    type GraphAnalysisOptions,
    type GraphEngine,
    type GraphAnalysisHandle
  } from '@graphspotlight/engine'
  import GraphPanel from './GraphPanel.svelte'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphAnalysisProps } from './props.js'

  const props: GraphAnalysisProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let element = $state<HTMLElement>()
  let handle = $state.raw<GraphAnalysisHandle | null>(null)

  const options = (source: GraphEngine): GraphAnalysisOptions => ({
    questions: props.questions,
    defaultQuestion: props.defaultQuestion,
    zoom: props.zoom,
    openGroups: props.openGroups,
    labels: props.labels,
    onAnswerChange: (change) => props.onanswerChange?.(change),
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
        const attached = attachGraphAnalysis(target, source, options(source))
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

  export function ask(questionId: string | null): void {
    handle?.ask(questionId)
  }
  export function getQuestion(): string | null {
    return handle?.getQuestion() ?? null
  }
</script>

{#if props.position === 'static' || props.engine !== undefined}
  <div class={props.class} style={props.style}><div bind:this={element}></div></div>
{:else}
  <!-- A long answer scrolls. The buttons in the other corners stay free. -->
  <GraphPanel
    position={props.position ?? 'top-left'}
    class={props.class}
    style="display:flex;max-height:max(50%, 100% - 160px);max-width:calc(100% - 108px);{props.style ?? ''}"
  >
    <div bind:this={element}></div>
  </GraphPanel>
{/if}
