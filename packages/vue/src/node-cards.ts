import {
  defineComponent,
  h,
  onBeforeUnmount,
  onMounted,
  shallowRef,
  watch,
  type PropType,
  type VNodeChild
} from 'vue'
import type { GraphNodeContent } from '@graphspotlight/engine'
import {
  attachGraphRow,
  CARD_AREA_STYLE,
  CARD_GROUP,
  CARD_LAYER_STYLE,
  type AttachedGraphRow,
  type NodeCard,
  type NodeCardGroup,
  type NodeCardHost
} from '@graphspotlight/engine/internal'

type NodeSlot = (node: GraphNodeContent) => VNodeChild

const shared = {
  host: { type: Object as PropType<NodeCardHost>, required: true as const },
  content: { type: Function as PropType<NodeSlot>, required: true as const }
}

/** One component per node, so that a change in one card renders only that one. */
const Card = /* @__PURE__ */ defineComponent({
  name: 'GraphNodeCard',
  props: {
    ...shared,
    card: { type: Object as PropType<NodeCard>, required: true as const }
  },
  setup(props) {
    const element = shallowRef<HTMLElement | null>(null)
    let detach: (() => void) | undefined
    onMounted(() => {
      detach = props.host.attachCard(props.card.key, element.value!)
    })
    onBeforeUnmount(() => detach?.())
    return () => h('div', { ref: element }, [props.content(props.card.node)])
  }
})

/** One component per group, so that a change in it leaves the others alone. */
const CardGroup = /* @__PURE__ */ defineComponent({
  name: 'GraphNodeCardGroup',
  props: {
    ...shared,
    group: { type: Object as PropType<NodeCardGroup>, required: true as const }
  },
  setup: (props) => () =>
    h(
      'div',
      { style: CARD_GROUP },
      props.group.cards.map((card) =>
        h(Card, {
          key: card.key,
          card,
          host: props.host,
          content: props.content
        })
      )
    )
})

/** The cards of the `node` slot, placed over the Canvas. */
export const NodeCards = /* @__PURE__ */ defineComponent({
  name: 'GraphNodeCards',
  props: {
    ...shared,
    groups: {
      type: Array as PropType<readonly NodeCardGroup[]>,
      required: true
    }
  },
  setup(props) {
    const layer = shallowRef<HTMLElement | null>(null)
    let detach: (() => void) | undefined
    onMounted(() => {
      detach = props.host.attachLayer(layer.value!)
    })
    onBeforeUnmount(() => detach?.())
    return () =>
      h('div', { style: CARD_AREA_STYLE }, [
        h(
          'div',
          { ref: layer, style: CARD_LAYER_STYLE },
          props.groups.map((group) =>
            h(CardGroup, {
              key: group.key,
              group,
              host: props.host,
              content: props.content
            })
          )
        )
      ])
  }
})

/**
 * A row of a card in the `node` slot that edges can connect to. An edge names it
 * in its attributes `sourceRow` and `targetRow`. The line ends beside the row
 * and follows when the card changes.
 *
 * A click on a row highlights everything that leads to it and everything that
 * it leads to. Style the rows with `[data-selected]` and `[data-on-path]`. In a
 * selected node, the Tab key reaches the rows, and Enter selects one.
 *
 * @experimental
 */
export const GraphRow = /* @__PURE__ */ defineComponent({
  name: 'GraphRow',
  props: {
    /** Names the row for `sourceRow` and `targetRow`. Unique within its node. */
    id: { type: String, required: true as const },
    /** `false` leaves clicks and keys to the card. Defaults to true. */
    selectable: { type: Boolean, default: true }
  },
  setup(props, { slots }) {
    const element = shallowRef<HTMLElement | null>(null)
    let row: AttachedGraphRow | undefined
    const options = () => ({ id: props.id, selectable: props.selectable })
    onMounted(() => {
      row = attachGraphRow(element.value!, options())
    })
    onBeforeUnmount(() => row?.dispose())
    watch(options, (next) => row?.update(next), { flush: 'post' })
    return () => h('div', { ref: element }, slots.default?.())
  }
})
