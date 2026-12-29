import type { GraphId } from '@graphspotlight/core'
import { CARD_ATTRIBUTE } from '@graphspotlight/renderer/internal'

import type { RowProps } from './card-rows.js'
import type { GraphEngine } from './graph-engine.js'
import {
  CARD_STYLE,
  createNodeContentStore,
  isSameContent,
  type Card,
  type GraphNodeContent,
  type NodeContentStore
} from './node-cards.js'
import type { GraphLayerRegistrar } from './structure.js'

/** A card as a component of an app sees it. The host places it. */
export interface NodeCard<NodeData = unknown> {
  readonly key: string
  /** The same object until something in it changes. */
  readonly node: GraphNodeContent<NodeData>
}

/** Cards that share one element with the style `CARD_GROUP`. */
export interface NodeCardGroup<NodeData = unknown> {
  readonly key: string
  /** The same list until something in it changes. */
  readonly cards: readonly NodeCard<NodeData>[]
}

/** The cards of one graph for frameworks that write their own elements. */
export interface NodeCardHost<NodeData = unknown> {
  readonly groups: () => readonly NodeCardGroup<NodeData>[]
  /** The element around all cards. Give it to `attachLayer` once it exists. */
  attachLayer(layer: HTMLElement): () => void
  /** Places and measures the element of a card until the returned function runs. */
  attachCard(key: string, element: HTMLElement): () => void
  updateRows(props: RowProps): void
  /** The graph was clicked. Null when it was not a node. */
  click(nodeId: GraphId | null): void
  nodesSelected(ids: readonly GraphId[]): void
  /** `onNewSizes` works as in `NodeContentStore.connect`. */
  connect(
    engine: GraphEngine<NodeData, unknown>,
    layers: GraphLayerRegistrar<NodeData, unknown>,
    surface: HTMLElement,
    onNewSizes: (first: boolean) => void
  ): () => void
}

/** The styles of the elements around the cards. */
export const CARD_AREA_STYLE =
  // Above the drawing, below the buttons and panels.
  'position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:1'
export const CARD_LAYER_STYLE =
  'position:absolute;left:0;top:0;transform-origin:0 0'
export const CARD_GROUP =
  'position:absolute;left:0;top:0;width:0;height:0;contain:size layout style'

interface CardOfElement {
  readonly key: string
  readonly id: GraphId
  readonly store: NodeContentStore<unknown>
}
const attached = new WeakMap<Element, CardOfElement>()

/** The card around an element, if there is one. */
export function cardAround(element: Element): CardOfElement | undefined {
  const card = element.closest(`[${CARD_ATTRIBUTE}]`)
  return card ? attached.get(card) : undefined
}

/**
 * Writes places and sizes itself, so that the framework only renders again when
 * the content of a card changes. `onChange` tells about that.
 */
export function createNodeCardHost<NodeData = unknown>(
  onChange: (groups: readonly NodeCardGroup<NodeData>[]) => void
): NodeCardHost<NodeData> {
  const store = createNodeContentStore<NodeData>()
  const elements = new Map<string, HTMLElement>()
  let groups: readonly NodeCardGroup<NodeData>[] = []
  let observer: ResizeObserver | undefined
  let isMeasuring = false

  store.subscribe(() => {
    const known = new Map(groups.map((group) => [group.key, group]))
    const next = store.groups().map(({ key, keys }) => {
      const old = known.get(key)
      const contents = new Map(old?.cards.map((card) => [card.key, card]))
      const cards = keys.map((key) => {
        const card = store.card(key)!
        const before = contents.get(key)
        return before && isSameContent(before.node, card)
          ? before
          : { key, node: contentOf(card) }
      })
      return old && isSameList(old.cards, cards) ? old : { key, cards }
    })
    if (isSameList(groups, next)) return
    groups = next
    onChange(next)
  })

  /** After the framework has written all new cards, before the page paints. */
  const measureSoon = () => {
    if (isMeasuring) return
    isMeasuring = true
    queueMicrotask(() => {
      isMeasuring = false
      if (elements.size > 0) store.measured(elements)
    })
  }

  return {
    groups: () => groups,
    updateRows: store.updateRows,
    click: store.click,
    nodesSelected: (ids) => store.currentRows()?.nodesSelected(ids),
    attachLayer(layer) {
      const area = layer.parentElement
      const onScroll = ({ target }: Event) => {
        // The browser scrolls to a focused element, but here the camera moves.
        if (target === area) area?.scrollTo(0, 0)
        else store.currentRows()?.touch()
      }
      area?.addEventListener('scroll', onScroll, true)
      store.attach(layer)
      return () => {
        area?.removeEventListener('scroll', onScroll, true)
        store.attach(null)
      }
    },
    attachCard(key, element) {
      const card = store.card(key)
      element.setAttribute(CARD_ATTRIBUTE, '')
      Object.assign(element.style, CARD_STYLE)
      store.attachCard(key, element)
      if (card)
        attached.set(element, {
          key,
          id: card.id,
          store: store as unknown as NodeContentStore<unknown>
        })
      elements.set(key, element)
      if (typeof ResizeObserver !== 'undefined')
        observer ??= new ResizeObserver((entries) =>
          store.measured(elements, new Set(entries.map(({ target }) => target)))
        )
      observer?.observe(element)
      measureSoon()
      return () => {
        observer?.unobserve(element)
        attached.delete(element)
        if (elements.get(key) !== element) return
        elements.delete(key)
        store.attachCard(key, null)
      }
    },
    connect(engine, layers, surface, onNewSizes) {
      const onPress = ({ target }: Event) => store.press(target)
      surface.addEventListener('pointerdown', onPress, true)
      // New data and filters change what a row leads to.
      const followRows = () => store.currentRows()?.update()
      const stopGraph = engine.on('graph:changed', () =>
        queueMicrotask(followRows)
      )
      const stopView = engine.onLifecycle('view:changed', () =>
        queueMicrotask(followRows)
      )
      const disconnect = store.connect(engine, layers, onNewSizes)
      return () => {
        surface.removeEventListener('pointerdown', onPress, true)
        stopGraph()
        stopView()
        disconnect()
      }
    }
  }
}

const isSameList = (old: readonly unknown[], next: readonly unknown[]) =>
  old.length === next.length && next.every((item, i) => item === old[i])

const contentOf = <NodeData>({
  id,
  label,
  data,
  selected,
  hovered,
  pinned
}: Card<NodeData>): GraphNodeContent<NodeData> => ({
  id,
  label,
  data,
  selected,
  hovered,
  pinned
})
