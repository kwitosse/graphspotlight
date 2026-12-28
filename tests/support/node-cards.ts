import { vi } from 'vitest'
import type { GraphEngine } from '@graphspotlight/engine'
import type { GraphLayout } from '@graphspotlight/layouts'

/** What the tests of cards in Vue, Svelte and Angular share. */
export const graph = {
  nodes: [
    { id: 'gateway', label: 'Gateway' },
    { id: 'orders', label: 'Orders' },
    { id: 'db', label: 'Database' }
  ],
  edges: [
    { id: 'go', source: 'gateway', target: 'orders' },
    { id: 'od', source: 'orders', target: 'db' }
  ]
}

export const tables = {
  nodes: [
    { id: 'raw', label: 'Raw', data: { rows: ['id', 'note'] } },
    { id: 'clean', label: 'Clean', data: { rows: ['order'] } }
  ],
  edges: [
    {
      id: 'link',
      source: 'raw',
      target: 'clean',
      attributes: { sourceRow: 'id', targetRow: 'order' }
    }
  ]
}

/** The widths that each run of `rowLayout` was told. */
export const sizes: (number | undefined)[][] = []

export const rowLayout: GraphLayout = {
  name: 'row',
  capabilities: { nodeGeometry: 'optional' },
  run: ({ nodes }, context) => {
    sizes.push(
      nodes.map(
        ({ key }) =>
          context?.geometry?.nodes.find((node) => node.key === key)?.size.width
      )
    )
    const width = nodes.length * 300
    return {
      positions: nodes.map(({ id, key }, i) => ({
        id,
        key,
        position: { x: i * 300, y: 0 }
      })),
      bounds: { minX: 0, minY: 0, maxX: width, maxY: 0, width, height: 0 },
      ...(context?.geometry && { provenance: context.geometry.provenance })
    }
  }
}

export const settle = () => new Promise((resolve) => setTimeout(resolve, 80))

export const cards = () => [
  ...document.querySelectorAll<HTMLElement>('[data-graphspotlight-card]')
]
export const card = (text: string) =>
  cards().find(({ textContent }) => textContent?.includes(text))!

/** Presses an element of a card where the graph has its node. */
export function press(
  engine: GraphEngine | null | undefined,
  nodeId: string,
  target: Element
): void {
  const { center, zoom, width, height } = engine!.getViewport()
  const { position } = engine!
    .viewSnapshot()
    .nodes.find(({ id }) => id === nodeId)!
  const init = {
    bubbles: true,
    cancelable: true,
    isPrimary: true,
    pointerId: 1,
    button: 0,
    clientX: width / 2 + (position!.x - center.x) * zoom,
    clientY: height / 2 + (position!.y - center.y) * zoom
  }
  target.dispatchEvent(new PointerEvent('pointerdown', { ...init, buttons: 1 }))
  target.dispatchEvent(new PointerEvent('pointerup', init))
}

/** A page without a real Canvas, in which a card is as wide as its text. */
export function mockCardPage(): HTMLElement {
  const context: unknown = new Proxy(
    {},
    {
      get: (_, key) =>
        key === 'measureText'
          ? (text: string) => ({ width: text.length * 6 })
          : () => undefined,
      set: () => true
    }
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => context as never
  )
  const page = HTMLElement.prototype
  vi.spyOn(page, 'clientWidth', 'get').mockReturnValue(800)
  vi.spyOn(page, 'clientHeight', 'get').mockReturnValue(400)
  vi.spyOn(page, 'offsetWidth', 'get').mockImplementation(function (
    this: HTMLElement
  ) {
    return this.hasAttribute('data-graphspotlight-card')
      ? (this.textContent?.trim().length ?? 0) * 10
      : 800
  })
  vi.spyOn(page, 'offsetHeight', 'get').mockImplementation(function (
    this: HTMLElement
  ) {
    return this.hasAttribute('data-graphspotlight-card') ? 60 : 400
  })
  vi.spyOn(page, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 800, 400)
  )
  sizes.length = 0
  const container = document.createElement('div')
  document.body.append(container)
  return container
}
