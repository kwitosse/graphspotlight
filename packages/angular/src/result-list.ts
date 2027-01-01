import type { ElementRef } from '@angular/core'
import {
  Component,
  effect,
  input,
  output,
  signal,
  untracked,
  viewChild
} from '@angular/core'
import type {
  ExplorationTarget,
  GraphResultListHandle,
  GraphResultListState
} from '@graphspotlight/interactions'
import { attachGraphResultList } from '@graphspotlight/interactions/internal'

import { countListeners } from './outputs.js'

/**
 * A list of results, such as search hits or a path, with a button for each and
 * messages for screen readers. It shows what you pass and never selects
 * anything itself. It also works outside `graphspotlight-graph`.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-result-list',
  standalone: true,
  template: '<div #list></div>',
  styles: [':host { display: block; }']
})
export class GraphResultListComponent {
  /** The rows, a message and whether the results are ready. */
  readonly state = input.required<GraphResultListState>()
  /** Name of the list for screen readers. */
  readonly label = input<string>()
  /**
   * The node or edge of the pressed row. Without a listener, the buttons are
   * disabled.
   */
  readonly activate = output<ExplorationTarget>()

  private readonly element = viewChild.required<ElementRef<HTMLElement>>('list')
  private readonly listeners = countListeners(this.activate)
  private readonly handle = signal<GraphResultListHandle | null>(null)

  constructor() {
    effect((onCleanup) => {
      const element = this.element().nativeElement
      const label = this.label()
      untracked(() => {
        const list = attachGraphResultList(element, {
          ...(label !== undefined && { label }),
          ...(this.listeners() > 0 && {
            onActivate: (target) => this.activate.emit(target)
          })
        })
        this.handle.set(list)
        onCleanup(() => {
          this.handle.set(null)
          list.dispose()
        })
      })
    })
    effect(() => {
      const state = this.state()
      const handle = this.handle()
      untracked(() => handle?.update(state))
    })
  }
}
