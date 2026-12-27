// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import {
  attachGraphFilter,
  attachGraphNeighborhood,
  createGraphEngine,
  type GraphEngine,
  type GraphFilterOptions
} from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  type RenderSnapshot
} from '@graphspotlight/renderer'

interface Account {
  readonly since?: Date
  readonly risk?: number
}
interface Transfer {
  readonly amount?: number
}
const at = (x: number, y: number) => ({ position: { x, y } })
const bank: RawGraph<Account, Transfer> = {
  nodes: [
    {
      id: 'a',
      data: { since: new Date('2020-01-01'), risk: 0.1 },
      ...at(0, 0)
    },
    {
      id: 'b',
      data: { since: new Date('2022-01-01'), risk: 0.5 },
      ...at(90, 0)
    },
    {
      id: 'c',
      data: { since: new Date('2024-01-01'), risk: 0.9 },
      ...at(0, 90)
    },
    { id: 'd', ...at(90, 90) },
    { id: 'alone', ...at(200, 90) }
  ],
  edges: [
    { id: 'a-b', source: 'a', target: 'b', data: { amount: 10 } },
    { id: 'b-c', source: 'b', target: 'c', data: { amount: 500 } },
    { id: 'c-d', source: 'c', target: 'd', data: { amount: 1000 } }
  ]
}
const amounts: GraphFilterOptions<Account, Transfer> = {
  facets: [
    { label: 'Amount', range: true, edgeValue: ({ data }) => data?.amount }
  ],
  defaultOpen: true
}

class Recorder extends CanvasGraphRenderer<Account, Transfer> {
  last: RenderSnapshot<Account, Transfer> | null = null
  override render(snapshot: RenderSnapshot<Account, Transfer>): void {
    this.last = snapshot
  }
}

let host: HTMLElement
let element: HTMLElement
let renderer: Recorder
let engine: GraphEngine<Account, Transfer>
beforeEach(() => {
  host = document.createElement('div')
  Object.defineProperties(host, {
    clientWidth: { value: 800 },
    clientHeight: { value: 600 }
  })
  document.body.append(host)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () =>
      new Proxy(
        {},
        {
          get: (_, key) =>
            key === 'measureText' ? () => ({ width: 9 }) : () => undefined,
          set: () => true
        }
      ) as never
  )
  renderer = new Recorder()
  engine = createGraphEngine({ graph: bank, renderer })
  engine.mount(host)
  element = document.createElement('div')
  host.append(element)
})
afterEach(() => {
  engine.destroy()
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

const items = () => {
  const { nodes, edges } = engine.viewSnapshot()
  return [...nodes, ...edges].map(({ id }) => id).join(' ')
}
const handles = () => [
  ...element.querySelectorAll<HTMLInputElement>('input[type="range"]')
]
const move = (index: number, progress: number) => {
  const handle = handles()[index]!
  handle.value = String(progress)
  handle.dispatchEvent(new Event('input'))
}
const press = (index: number, key: string) =>
  handles()[index]!.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  )
/** The clear items, or everything when nothing fades. */
const clear = () => {
  engine.render()
  const { highlightedNodeIds, highlightedEdgeIds } = renderer.last!.interaction
  return [...highlightedNodeIds, ...highlightedEdgeIds].join(' ')
}

describe('a filter with a range', () => {
  it('hides amounts outside of its handles and leaves full ends open', () => {
    const changed = vi.fn()
    const filter = attachGraphFilter(element, engine, {
      ...amounts,
      onRangesChange: changed
    })
    expect(
      handles().map(
        (handle) => handle.ariaLabel ?? handle.getAttribute('aria-label')
      )
    ).toEqual(['From', 'To'])
    move(0, 0.3)
    expect(items()).toBe('a b c d alone b-c c-d')
    const [from, to] = filter.getRanges().Amount!
    expect(from).toBeGreaterThan(10)
    // Round steps, and no upper limit while the handle is at its end.
    expect(from! % 5).toBe(0)
    expect(to).toBeNull()
    expect(changed).toHaveBeenLastCalledWith({ Amount: [from, null] })
    expect(element.querySelector('button')!.textContent).toBe('Filter, 1 range')

    engine.store.addEdge({
      id: 'large',
      source: 'a',
      target: 'c',
      data: { amount: 5000 }
    })
    expect(items()).toContain('large')
    filter.setRanges({ Amount: [null, 400] })
    expect(items()).toBe('a b c d alone a-b')
    move(1, 1)
    expect(filter.getRanges()).toEqual({})
    filter.setRanges({ Amount: [600, 700] })
    filter()
    expect(items()).toBe('a b c d alone a-b b-c c-d large')
  })

  it('moves with the arrow keys and keeps the handles in order', () => {
    const filter = attachGraphFilter(element, engine, amounts)
    press(0, 'PageUp')
    const [first] = filter.getRanges().Amount!
    expect(first).toBeGreaterThan(90)
    press(0, 'ArrowLeft')
    expect(filter.getRanges().Amount![0]).toBeLessThan(first!)
    move(1, 0)
    // The upper handle stops at the lower one.
    const [low, high] = filter.getRanges().Amount!
    expect(high).toBe(low)
  })

  it('reads dates and small fractions, and keeps items without a value', () => {
    const filter = attachGraphFilter(element, engine, {
      facets: [
        { label: 'Since', range: true, nodeValue: ({ data }) => data?.since },
        { label: 'Risk', range: true, nodeValue: ({ data }) => data?.risk }
      ],
      defaultOpen: true,
      defaultRanges: { Since: [Date.UTC(2021, 0), null] }
    })
    expect(items()).toBe('b c d alone b-c c-d')
    expect(element.textContent).toContain('2024')
    filter.setRanges({})
    move(3, 0.5)
    const [, to] = filter.getRanges().Risk!
    expect(to).toBe(0.5)
    expect(items()).toBe('a b d alone a-b')
  })

  it('hides nodes that lose all of their edges, but not lonely ones', () => {
    const filter = attachGraphFilter(element, engine, {
      ...amounts,
      hideUnconnected: true,
      defaultRanges: { Amount: [900, null] }
    })
    expect(items()).toBe('c d alone c-d')
    filter.update(amounts)
    expect(items()).toBe('a b c d alone c-d')
  })

  it('fades instead of hiding, together with a neighborhood', () => {
    const filter = attachGraphFilter(element, engine, {
      ...amounts,
      others: 'fade',
      hideUnconnected: true,
      defaultRanges: { Amount: [400, null] }
    })
    expect(items()).toBe('a b c d alone a-b b-c c-d')
    expect(clear()).toBe('b c d alone b-c c-d')
    const neighborhood = attachGraphNeighborhood(engine, {
      nodeId: 'b',
      others: 'fade',
      fitToView: false
    })
    expect(clear()).toBe('b c b-c')
    // Nothing fits both, so everything fades.
    filter.setRanges({ Amount: [2000, null] })
    neighborhood.update({ nodeId: 'a', steps: 0, others: 'fade' })
    expect(clear()).not.toBe('')
    expect(clear()).not.toMatch(/\b[abcd]\b/)
    neighborhood()
    filter()
    expect(clear()).toBe('')
  })

  it('reports an error while it draws and goes on', async () => {
    const failed = vi.fn()
    let fails = false
    attachGraphFilter(element, engine, {
      facets: [
        {
          label: 'Risk',
          range: true,
          nodeValue: ({ data }) => {
            if (fails) throw new Error('No risk')
            return data?.risk
          }
        }
      ],
      others: 'fade',
      defaultRanges: { Risk: [0.4, null] },
      onError: failed
    })
    expect(clear()).toContain('b c')
    fails = true
    engine.store.addNode({ id: 'new' })
    expect(clear()).toBe('')
    await Promise.resolve()
    expect(failed).toHaveBeenCalled()
  })

  it('shows a title only when there is nothing to choose', () => {
    attachGraphFilter(element, engine, {
      facets: [{ label: 'Same', range: true, nodeValue: () => 7 }],
      defaultOpen: true
    })
    expect(handles()).toEqual([])
    expect(element.textContent).toContain('Same7')
    expect(() => attachGraphFilter(element, engine, amounts)).toThrow('already')
  })
})
