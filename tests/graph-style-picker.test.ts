// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import {
  attachGraphLegend,
  attachGraphStylePicker,
  createGraphEngine,
  groupViewNodeId,
  type GraphEngine,
  type GraphStylePickerOptions
} from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createColorStyleScale,
  type RenderSnapshot
} from '@graphspotlight/renderer'

interface Service {
  readonly team?: string
  readonly load?: number
}
interface Call {
  readonly rate: number
}
const at = (x: number, y: number) => ({ position: { x, y } })
const services: RawGraph<Service, Call> = {
  nodes: [
    { id: 'web', data: { team: 'Shop', load: 10 }, ...at(0, 0) },
    { id: 'cart', data: { team: 'Shop', load: 100 }, ...at(90, 0) },
    { id: 'pay', data: { team: 'Money', load: 1000 }, ...at(0, 90) },
    { id: 'old', ...at(90, 90) }
  ],
  edges: [
    { id: 'web-cart', source: 'web', target: 'cart', data: { rate: 1 } },
    { id: 'web-pay', source: 'web', target: 'pay', data: { rate: 9 } }
  ]
}
const options: GraphStylePickerOptions<Service, Call> = {
  fields: [
    { label: 'Team', nodeValue: ({ data }) => data?.team },
    { label: 'Load', nodeValue: ({ data }) => data?.load },
    { label: 'Rate', edgeValue: ({ data }) => data?.rate }
  ],
  colors: ['#111111', '#222222'],
  gradient: ['#000000', '#ffffff']
}

class Recorder extends CanvasGraphRenderer<Service, Call> {
  last: RenderSnapshot<Service, Call> | null = null
  override render(snapshot: RenderSnapshot<Service, Call>): void {
    this.last = snapshot
  }
}
let renderer: Recorder
let engine: GraphEngine<Service, Call>
let element: HTMLElement
beforeEach(() => {
  const host = document.createElement('div')
  Object.defineProperties(host, {
    clientWidth: { value: 800 },
    clientHeight: { value: 600 }
  })
  element = document.createElement('div')
  document.body.append(host, element)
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
  engine = createGraphEngine({
    graph: services,
    renderer,
    styleRules: {
      nodes: [
        { id: 'own', appearance: { node: { fill: '#abcdef', opacity: 1 } } }
      ]
    }
  })
  engine.mount(host)
})
afterEach(() => {
  engine.destroy()
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

const looks = () => {
  engine.render()
  const { nodes, edges } = renderer.last!
  return {
    fill: nodes.map(({ style }) => style.fill),
    radius: nodes.map(({ style }) => Math.round(style.radius)),
    stroke: edges.map(({ style }) => style.stroke),
    width: edges.map(({ style }) => style.strokeWidth)
  }
}
const menus = () => [...element.querySelectorAll('select')]
const pick = (menu: number, value: string) => {
  menus()[menu]!.value = value
  menus()[menu]!.dispatchEvent(new Event('change'))
}
const visible = () =>
  engine
    .viewSnapshot()
    .nodes.map(({ id }) => id)
    .join(' ')

describe('attachGraphStylePicker', () => {
  it('offers fields and leaves the graph alone without a choice', () => {
    const before = looks()
    const picker = attachGraphStylePicker(element, engine, {
      ...options,
      connections: true
    })
    expect(
      menus().map((menu) => [...menu.options].map(({ text }) => text))
    ).toEqual([
      ['None', 'Team', 'Load', 'Rate', 'Connections'],
      ['None', 'Load', 'Rate', 'Connections']
    ])
    expect(looks()).toEqual(before)
    expect(picker.getChoice()).toEqual({ colorBy: null, sizeBy: null })
  })

  it('sets colors and sizes with their legends, and takes them back', () => {
    const before = looks()
    const chosen = vi.fn()
    const picker = attachGraphStylePicker(element, engine, {
      ...options,
      onChoiceChange: chosen
    })
    pick(0, 'Team')
    // In the order of the names. Without a team, a node gets the gray.
    const gray = engine.getTheme().edge.stroke
    expect(looks().fill).toEqual(['#222222', '#222222', '#111111', gray])
    expect(element.textContent).toContain('MoneyShopOther')
    pick(1, 'Load')
    const { radius } = looks()
    expect(radius[2]).toBeGreaterThan(radius[1]!)
    expect(radius[1]).toBeGreaterThan(radius[0]!)
    expect(chosen).toHaveBeenLastCalledWith({ colorBy: 'Team', sizeBy: 'Load' })

    // Rules of the app change below those of the control.
    engine.setStyleRules({
      nodes: [{ id: 'own', appearance: { node: { opacity: 0.5 } } }]
    })
    expect(looks().fill[0]).toBe('#222222')
    expect(engine.getStyleRules().nodes.map(({ id }) => id)).toEqual(['own'])
    engine.setStyleRules({
      nodes: [
        { id: 'own', appearance: { node: { fill: '#abcdef', opacity: 1 } } }
      ]
    })
    picker.setChoice({ colorBy: null })
    expect(looks().fill[0]).toBe('#abcdef')
    picker()
    expect(looks()).toEqual(before)
    expect(element.childElementCount).toBe(0)
  })

  it('colors and widens edges, and counts connections', () => {
    attachGraphStylePicker(element, engine, {
      ...options,
      connections: true,
      defaultColorBy: 'Rate',
      defaultSizeBy: 'Rate'
    })
    expect(looks()).toMatchObject({
      stroke: ['#000000', '#ffffff'],
      width: [1, 7],
      fill: ['#abcdef', '#abcdef', '#abcdef', '#abcdef']
    })
    pick(0, 'connections')
    expect(looks().fill).toEqual(['#ffffff', '#808080', '#808080', '#000000'])
    engine.store.removeEdge('web-pay')
    expect(looks().fill).toEqual(['#ffffff', '#ffffff', '#000000', '#000000'])
  })

  it('keeps the color of a value and gives new ones a free color', () => {
    attachGraphStylePicker(element, engine, {
      ...options,
      colors: ['#111111', '#222222', '#333333'],
      defaultColorBy: 'Team'
    })
    const [shop, , money] = looks().fill
    for (const [id, team] of ['Art', 'Art', 'Art', 'Best'].entries())
      engine.store.addNode({ id, data: { team } })
    const { fill } = looks()
    expect(fill.slice(0, 3)).toEqual([shop, shop, money])
    expect(fill[4]).toBe('#333333')
    // There are no colors left.
    expect(fill[7]).toBe(engine.getTheme().edge.stroke)
  })

  it('spreads amounts with a logarithm and shows one number as a color', () => {
    const picker = attachGraphStylePicker(element, engine, {
      ...options,
      fields: [
        {
          label: 'Load',
          nodeValue: ({ data }) => data?.load,
          transform: 'log'
        },
        { label: 'Version', nodeValue: () => 3 }
      ],
      defaultColorBy: 'Load'
    })
    expect(looks().fill[1]).toBe('#808080')
    picker.setChoice({ colorBy: 'Version', sizeBy: 'Version' })
    expect(new Set(looks().fill)).toEqual(new Set(['#111111']))
    expect(element.textContent).toContain('3')
  })

  it('leaves closed groups alone, and hides with its legend', () => {
    attachGraphStylePicker(element, engine, {
      ...options,
      defaultColorBy: 'Team'
    })
    const entry = [...element.querySelectorAll('button')].find(
      ({ textContent }) => textContent === 'Shop'
    )!
    entry.click()
    expect(visible()).toBe('pay old')
    pick(0, '')
    expect(visible()).toBe('web cart pay old')
    pick(0, 'Team')
    engine.setViewGroups({
      groups: [{ id: 'g', nodeIds: ['web', 'cart'] }],
      collapsedGroupIds: ['g']
    })
    engine.render()
    const group = renderer.last!.nodes.find(
      ({ key }) => key === groupViewNodeId('g')
    )!
    expect(group.style.fill).toBe('#abcdef')
  })

  it('reports an error and allows one per graph', () => {
    const failed = vi.fn()
    attachGraphStylePicker(element, engine, {
      fields: [
        {
          label: 'Broken',
          nodeValue: () => {
            throw new Error('Broken')
          }
        }
      ],
      onError: failed
    })
    expect(failed).toHaveBeenCalled()
    expect(() =>
      attachGraphStylePicker(document.createElement('div'), engine, options)
    ).toThrow('already')
  })
})

describe('the colors of a legend', () => {
  const attach = (transform: 'linear' | 'log' = 'linear') =>
    attachGraphLegend(element, engine, {
      sections: [
        {
          scale: createColorStyleScale({
            domain: [10, 1000],
            range: ['#000000', '#ffffff'],
            missing: '#777777',
            transform
          }),
          nodeValue: ({ data }) => data?.load
        }
      ]
    })
  const handles = () => [
    ...element.querySelectorAll<HTMLInputElement>('input[type="range"]')
  ]
  const move = (index: number, progress: number) => {
    handles()[index]!.value = String(progress)
    handles()[index]!.dispatchEvent(new Event('input'))
  }

  it('hide what lies outside of the handles', () => {
    const legend = attach('log')
    move(0, 0.4)
    // Halfway in the logarithm is 100. Without a value, a node stays.
    expect(visible()).toBe('cart pay old')
    move(1, 0.6)
    expect(visible()).toBe('cart old')
    expect(handles()[0]!.getAttribute('aria-valuetext')).toBe('63.1')
    move(0, 0)
    move(1, 1)
    expect(visible()).toBe('web cart pay old')
    move(0, 0.4)
    legend()
    expect(visible()).toBe('web cart pay old')
  })

  it('highlight the nodes with about the value under the pointer', () => {
    attach()
    const slider = handles()[0]!.parentElement!.parentElement!
    slider.getBoundingClientRect = () => new DOMRect(0, 0, 116, 34)
    const hover = (clientX: number) =>
      slider.dispatchEvent(new PointerEvent('pointermove', { clientX }))
    hover(108)
    expect(engine.getInteractionState().highlightedNodeIds).toEqual(['pay'])
    hover(10)
    expect(engine.getInteractionState().highlightedNodeIds).toEqual(['web'])
    slider.dispatchEvent(new PointerEvent('pointerleave'))
    expect(engine.getInteractionState().highlightedNodeIds).toEqual([])
  })

  it('only explain without a value function', () => {
    attachGraphLegend(element, engine, {
      sections: [
        {
          scale: createColorStyleScale({
            domain: [0, 1],
            range: ['#000000', '#ffffff'],
            missing: '#777777'
          })
        }
      ]
    })
    expect(handles()).toEqual([])
  })
})
