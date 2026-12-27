import {
  defineComponent,
  h,
  shallowRef,
  watch,
  watchPostEffect,
  type PropType
} from 'vue'
import type {
  ExplorationTarget,
  GraphResultListHandle,
  GraphResultListState
} from '@graphspotlight/interactions'
import { attachGraphResultList } from '@graphspotlight/interactions/internal'

/**
 * A list of results, such as search hits or a path, with a button for each and
 * messages for screen readers. It shows what you pass and never selects
 * anything itself. It also works outside `Graph`.
 */
export const GraphResultList = /* @__PURE__ */ defineComponent({
  name: 'GraphResultList',
  props: {
    /** The rows, a message and whether the results are ready. */
    state: {
      type: Object as PropType<GraphResultListState>,
      required: true
    },
    /** Name of the list for screen readers. */
    label: { type: String },
    /**
     * Listen with `@activate`. It gets the node or edge of the pressed row.
     * Without a listener, the buttons are disabled.
     */
    onActivate: {
      type: Function as PropType<(target: ExplorationTarget) => void>
    }
  },
  setup(props) {
    const host = shallowRef<HTMLElement | null>(null)
    const list = shallowRef<GraphResultListHandle | null>(null)
    watch(
      // A getter for the host too: Vue runs the callback after every change when
      // a shallow ref is in the list, and a new list would lose the focus.
      [
        () => host.value,
        () => props.label,
        () => props.onActivate !== undefined
      ] as const,
      ([element, label, canActivate], _previous, onCleanup) => {
        if (element === null) return
        const attached = attachGraphResultList(element, {
          ...(label !== undefined && { label }),
          ...(canActivate && {
            onActivate: (target) => props.onActivate?.(target)
          })
        })
        list.value = attached
        onCleanup(() => {
          list.value = null
          attached.dispose()
        })
      },
      { flush: 'post' }
    )
    // Follows a new state and changes inside a reactive one.
    watchPostEffect(() => list.value?.update(props.state))
    return () => h('div', { ref: host })
  }
})
