import type { GraphId } from '@graphspotlight/core'
import { CARD_ATTRIBUTE } from '@graphspotlight/renderer/internal'

import type { RowProps } from './card-rows.js'
import type { GraphEngine } from './graph-engine.js'
import {
  createNodeContentStore,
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

/** The cards of one graph for frameworks that write their own elements. */
export interface NodeCardHost<NodeData = unknown> {
  readonly cards: () => readonly NodeCard<NodeData>[]
  /** The element around all cards. Give it to `attachLayer` once it exists. */
  attachLayer(layer: HTMLElement): () => void
  /** Places and measures the element of a card until the returned function runs. */
  attachCard(key: string, element: HTMLElement): () => void
  /** Call it before a layout of a new graph. */
  keepSizes(): void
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

/** The styles of the two elements around the cards. */
export const CARD_AREA_STYLE =
  // Above the drawing, below the buttons and panels.
  'position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:1'
export const CARD_LAYER_STYLE =
  'position:absolute;left:0;top:0;transform-origin:0 0'

const CARD_STYLE =
  'position:absolute;left:0;top:0;width:max-content;pointer-events:auto;' +
  // A drag moves the card instead of selecting its text.
  '-webkit-user-select:none;user-select:none;outline-offset:2px'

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
  onChange: (cards: readonly NodeCard<NodeData>[]) => void
): NodeCardHost<NodeData> {
  const store = createNodeContentStore<NodeData>()
  const elements = new Map<string, HTMLElement>()
  let contents: readonly NodeCard<NodeData>[] = []
  let observer: ResizeObserver | undefined
  let isMeasuring = false

  store.subscribe(() => {
    const known = new Map(contents.map((card) => [card.key, card]))
    const next = store.get().map((card) => {
      const element = elements.get(card.key)
      if (element) placeCard(element, card)
      const old = known.get(card.key)
      return old && isSameContent(old.node, card)
        ? old
        : { key: card.key, node: contentOf(card) }
    })
    if (
      next.length === contents.length &&
      next.every((card, i) => card === contents[i])
    )
      return
    contents = next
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
    cards: () => contents,
    keepSizes: store.keepSizes,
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
      const card = store.get().find((card) => card.key === key)
      element.setAttribute(CARD_ATTRIBUTE, '')
      element.style.cssText = CARD_STYLE
      if (card) {
        placeCard(element, card)
        attached.set(element, {
          key,
          id: card.id,
          store: store as unknown as NodeContentStore<unknown>
        })
      }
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
        if (elements.get(key) === element) elements.delete(key)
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

function isSameContent<NodeData>(
  old: GraphNodeContent<NodeData>,
  card: Card<NodeData>
): boolean {
  return (Object.keys(old) as (keyof typeof old)[]).every(
    (name) => old[name] === card[name]
  )
}

function placeCard(element: HTMLElement, card: Card<unknown>): void {
  const { style } = element
  const { selected } = card
  element.toggleAttribute('data-selected', selected)
  style.transform = `translate(${card.x}px,${card.y}px) translate(-50%,-50%)`
  style.opacity = String(card.opacity)
  style.visibility = card.placed ? 'visible' : 'hidden'
  style.outline = selected || card.focused ? `2px solid ${card.ring}` : ''
  style.zIndex = selected || card.hovered ? '1' : ''
}
