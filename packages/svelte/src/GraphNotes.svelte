<script lang="ts">
  import { attachGraphNotes, type GraphNotesHandle } from '@graphspotlight/engine'
  import { forwardMethods, idleNotes, LIST_PANEL_Z_INDEX } from '@graphspotlight/engine/internal'
  import Control from './Control.svelte'
  import type { GraphNotesProps } from './props.js'

  const props: GraphNotesProps = $props()
  let control = $state<{ current(): GraphNotesHandle | null }>()
  export const { goTo, add } = forwardMethods(idleNotes, () => control?.current() ?? null)
</script>

<Control bind:this={control} {props} attach={attachGraphNotes} place={{ kind: 'corner', corner: 'top-left', style: `z-index:${LIST_PANEL_Z_INDEX};` }} />
