import type { ComponentInternals, SvelteComponent } from 'svelte'
import type { ControlHandle } from '@graphspotlight/engine/internal'
import type { ControlProps } from './control.js'

/** Generic, so that `bind:this` knows the methods of the control. */
declare const Control: {
  new <
    Options extends object,
    Attached extends ControlHandle<Options>
  >(options: {
    readonly target: Element
    readonly props?: ControlProps<Options, Attached>
  }): SvelteComponent<ControlProps<Options, Attached>> & {
    current(): Attached | null
  }
  <Options extends object, Attached extends ControlHandle<Options>>(
    internals: ComponentInternals,
    props: ControlProps<Options, Attached>
  ): { current(): Attached | null }
}
export default Control
