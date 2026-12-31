import {
  computed,
  defineComponent,
  h,
  shallowRef,
  watch,
  type PropType,
  type StyleValue
} from 'vue'
import {
  PANEL_BOTTOM,
  PANEL_TOP,
  placePanel
} from '@graphspotlight/engine/internal'

import { useGraphView } from './view.js'

/** @experimental */
export type GraphPanelPosition =
  'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

export function panelStyle(position: GraphPanelPosition): StyleValue {
  const [vertical, horizontal] = position.split('-') as [
    'top' | 'bottom',
    'left' | 'right'
  ]
  return {
    position: 'absolute',
    // A timeline and other panels in the same corner move it further in.
    [vertical]: vertical === 'top' ? PANEL_TOP : PANEL_BOTTOM,
    [horizontal]: '12px',
    // Above the layers of the renderer.
    zIndex: 100
  }
}

/**
 * Places your own content in a corner, inside `Graph` and above the drawing.
 * Panels in the same corner stand below each other.
 *
 * @experimental
 */
export const GraphPanel = /* @__PURE__ */ defineComponent({
  name: 'GraphPanel',
  props: {
    /** Corner of the graph. */
    position: {
      type: String as PropType<GraphPanelPosition>,
      default: 'top-left'
    }
  },
  setup(props, { slots }) {
    const element = shallowRef<HTMLElement | null>(null)
    const surrounding = useGraphView()
    const engine = computed(() => surrounding?.engine ?? null)
    watch(
      [element, () => props.position, engine] as const,
      ([panel, position, current], _previous, onCleanup) => {
        if (panel)
          onCleanup(
            placePanel(
              panel,
              () => (position.startsWith('top') ? 'top' : 'bottom'),
              current
            )
          )
      },
      { flush: 'post' }
    )
    return () =>
      h(
        'div',
        { ref: element, style: panelStyle(props.position) },
        slots.default?.()
      )
  }
})
