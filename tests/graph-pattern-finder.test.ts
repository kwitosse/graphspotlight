// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createStarSearch,
  findPatternInSlices
} from '@graphspotlight/analytics'
import type { RawGraph } from '@graphspotlight/core'
import {
  attachGraphFilter,
  attachGraphHistory,
  attachGraphPatternFinder,
  createGraphEngine,
  type GraphEngine,
  type GraphFoundPattern,
  type GraphPatternFinderChange,
  type GraphPatternFinderHandle,
  type GraphPatternFinderOptions
} from '@graphspotlight/engine'
import {
  Graph,
  GraphPatternFinder,
  type GraphPatternFinderRef,
  type GraphRef
} from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  OnDemandCanvasGraphRenderer
} from '@graphspotlight/renderer'

interface Item {
  readonly type: string
  readonly phone?: string
}
interface Line {
  readonly type: string
}
/** Each person has an address. Those of b1 and b2 share theirs, as c1 and c2 do. */
const homes = {
  a1: 'a',
  a2: 'a',
  b1: 'b',
  b2: 'b',
  c1: 'c',
  c2: 'c',
  d1: 'd'
}
const graph: RawGraph<Item, Line> = {
  nodes: [
    ...Object.keys(homes).map((id) => ({
      id,
      data: { type: id === 'c2' ? 'company' : 'person', phone: `0${id}` }
    })),
    ...['a', 'b', 'c', 'd'].map((id) => ({ id, data: { type: 'address' } }))
  ].map((node, index) => ({
    ...node,
    label: node.id.toUpperCase(),
    position: { x: (index % 4) * 150 + 60, y: Math.floor(index / 4) * 150 + 60 }
  })),
  edges: Object.entries(homes).map(([person, home]) => ({
    id: `${person}-${home}`,
    // One address was entered the other way around.
    source: person === 'b2' ? home : person,
    target: person === 'b2' ? person : home,
    directed: true,
    data: { type: 'lives at' }
  }))
}
const settle = (milliseconds = 60) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds))
const all = <Found extends HTMLElement>(selector: string) => [
  ...document.querySelectorAll<Found>(selector)
]
const button = (name: string) =>
  all('button').find(
    (button) =>
      (button.getAttribute('aria-label') ?? button.textContent) === name &&
      button.style.display !== 'none'
  )!
/** The history has a status as well. */
const status = () => all('[role="status"][tabindex]')[0]!.textContent
const rows = () => all('li button').map(({ textContent }) => textContent)
const boxes = () =>
  all('fieldset label').map(
    (label) =>
      `${label.querySelector('input')!.checked ? '+' : '-'} ${label.querySelector('span')!.textContent}`
  )
const toggle = (name: string) =>
  all('fieldset label')
    .find((label) => label.querySelector('span')!.textContent === name)!
    .querySelector('input')!
    .click()

let host: HTMLElement
beforeEach(() => {
  // happy-dom has no Canvas. Any call and any property is fine here.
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
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 800, 600)
  )
  // Camera moves end at once.
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduced-motion')
  }))
  host = document.createElement('div')
  document.body.append(host)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

describe('attachGraphPatternFinder', () => {
  let engine: GraphEngine<Item, Line>
  let finder: GraphPatternFinderHandle<Item, Line>
  let changes: (GraphPatternFinderChange | null)[]
  const attach = async (
    options: Partial<GraphPatternFinderOptions<Item, Line>> = {}
  ) => {
    const element = document.createElement('div')
    host.append(element)
    finder = attachGraphPatternFinder(element, engine, {
      find: findPatternInSlices,
      onMatchChange: (change) => changes.push(change),
      ...options
    })
    await settle()
  }
  const select = async (nodes: string[], edges: string[] = []) => {
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: nodes,
      selectedEdgeIds: edges
    })
    engine.render()
    await settle()
  }
  const press = async (name: string) => {
    button(name).click()
    await settle()
  }
  /** What stays clear while everything else fades. */
  const clear = () => {
    const render = vi.spyOn(CanvasGraphRenderer.prototype, 'render')
    engine.render()
    const { interaction } = render.mock.lastCall![0]
    render.mockRestore()
    return [...interaction.highlightedNodeIds].sort().join(' ')
  }
  const found = () =>
    changes.at(-1)?.matches.map(({ nodeIds }) => [...nodeIds].sort().join(' '))

  beforeEach(() => {
    changes = []
    engine = createGraphEngine({
      graph,
      renderer: new CanvasGraphRenderer<Item, Line>()
    })
    const surface = document.createElement('div')
    host.append(surface)
    engine.mount(surface)
  })
  afterEach(() => engine.destroy())

  it('tells what to select before it can search', async () => {
    await attach({ defaultOpen: true })
    const more = button('Find more like this')
    expect(more.getAttribute('aria-disabled')).toBe('true')
    const panel = more.parentElement!
    expect(panel.textContent).toContain('Select two or more connected nodes')
    await select(['a1', 'b1'])
    expect(panel.textContent).toContain('Nothing connects')
    expect(more.getAttribute('aria-disabled')).toBe('true')
    more.click()
    expect(changes).toEqual([])
    await select(['a1', 'a'])
    expect(more.getAttribute('aria-disabled')).toBe('false')
  })

  it('finds more places, and goes through them', async () => {
    await attach()
    await select(['a1', 'a2', 'a'])
    await press('Find pattern')
    await press('Find more like this')
    // The type of nodes and edges counts at first, and so does the direction.
    // A phone number that nobody else has can not be chosen.
    expect(boxes()).toEqual(['+ Type', '+ Edge type', '+ Edge direction'])
    expect(status()).toBe('No other place like this.')
    expect(found()).toEqual(['a a1 a2'])

    toggle('Edge direction')
    await settle()
    expect(status()).toBe('1 more place like this')
    expect(rows()).toEqual(['B1, B2, B'])
    toggle('Type')
    await settle()
    expect(status()).toBe('2 more places like this')
    expect(found()).toEqual(['a a1 a2', 'b b1 b2', 'c c1 c2'])
    expect(clear()).toBe('a a1 a2 b b1 b2 c c1 c2')

    await press('Next place')
    expect(status()).toBe('Place 2 of 3')
    expect(changes.at(-1)).toMatchObject({
      nodeIds: ['a1', 'a2', 'a'],
      shapeId: null,
      status: 'complete',
      index: 1
    })
    expect(clear()).toBe('b b1 b2')
    expect(rows()).toHaveLength(3)
    button('B1').click()
    expect(engine.getInteractionState().selectedNodeIds).toEqual(['b1'])

    await press('Next place')
    await press('Next place')
    expect(status()).toBe('Place 1 of 3')
    await press('Previous place')
    expect(status()).toBe('Place 3 of 3')
    await press('← Show all 3 places')
    expect(changes.at(-1)!.index).toBeNull()

    await press('Close')
    expect(changes.at(-1)).toBeNull()
    expect(clear()).toBe('')
    expect(button('Find pattern').getAttribute('aria-expanded')).toBe('false')
  })

  it('closes with Escape and gives the focus back', async () => {
    await attach({ defaultOpen: true })
    const close = button('Close')
    close.focus()
    close.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    )
    expect(document.activeElement).toBe(button('Find pattern'))
  })

  it('compares only the edges that a person chose', async () => {
    await attach({ defaultOpen: true, defaultFields: [] })
    await select([], ['a1-a'])
    await press('Find more like this')
    expect(changes.at(-1)!.matches).toHaveLength(7)
    expect(status()).toBe('6 more places like this')
  })

  it('searches for shapes, and names one that does not exist', async () => {
    const onError = vi.fn()
    await attach({
      shapes: [createStarSearch({ minLeaves: 2 })],
      onError
    })
    finder.open({ shapeId: 'stars' })
    await settle()
    expect(button('Stars').getAttribute('aria-pressed')).toBe('true')
    expect(status()).toBe('3 places')
    expect(rows()).toHaveLength(3)
    expect(changes.at(-1)).toMatchObject({ shapeId: 'stars', nodeIds: null })
    finder.open({ shapeId: 'moons' })
    expect(onError.mock.lastCall![0]).toEqual(
      new TypeError('The pattern finder has no shape "moons".')
    )
    finder.close()
    expect(changes.at(-1)).toBeNull()
  })

  it('says when there can be more places', async () => {
    await attach({ maxMatches: 1, defaultFields: [] })
    finder.open({ nodeIds: ['a1', 'a'] })
    await settle()
    expect(changes.at(-1)!.status).toBe('matches')
    expect(status()).toBe('The first 1 more place like this. There are more.')
  })

  it('looks only at what filters leave, and again after new data', async () => {
    await attach({ defaultFields: [] })
    const element = document.createElement('div')
    host.append(element)
    const filter = attachGraphFilter(element, engine, {
      facets: [{ label: 'Type', nodeValue: ({ data }) => data?.type }],
      defaultHidden: { Type: ['company'] }
    })
    engine.render()
    finder.open({ nodeIds: ['a1', 'a2', 'a'] })
    await settle()
    toggle('Edge direction')
    await settle()
    expect(found()).toEqual(['a a1 a2', 'b b1 b2'])
    filter()
    engine.render()
    await settle(300)
    expect(found()).toHaveLength(3)

    await press('Previous place')
    expect(status()).toBe('Place 3 of 3')
    engine.store.removeEdge('c1-c')
    engine.render()
    await settle(300)
    expect(changes.at(-1)).toMatchObject({ index: null })
    expect(found()).toHaveLength(2)
    engine.store.removeNode('a')
    engine.render()
    await settle(300)
    // What the person asked about is gone.
    expect(status()).toMatch(/connect/)
  })

  it('shows a slow search, stops an old one and reports an error', async () => {
    const signals: AbortSignal[] = []
    let answer: (found: GraphFoundPattern) => void = () => {}
    const onError = vi.fn()
    await attach({
      onError,
      find: (_graph, _pattern, { signal }) => {
        signals.push(signal)
        return new Promise((resolve) => (answer = resolve))
      }
    })
    finder.open({ nodeIds: ['a1', 'a'] })
    await settle(300)
    expect(status()).toBe('Searching …')
    const old = answer
    finder.open({ nodeIds: ['b1', 'b'] })
    await settle()
    expect(signals.map(({ aborted }) => aborted)).toEqual([true, false])
    old({ matches: [], status: 'complete' })
    await settle()
    expect(changes).toEqual([])
    answer({ matches: [], status: 'steps' })
    await settle()
    // The place that a person started from always counts.
    expect(found()).toEqual(['b b1'])

    const error = new Error('No answer')
    finder.update({ find: () => Promise.reject(error), onError })
    finder.open({ nodeIds: ['c1', 'c'] })
    await settle()
    expect(onError).toHaveBeenCalledWith(error)
    expect(status()).toBe('The search failed.')
  })

  it('goes back and forward with the history', async () => {
    const element = document.createElement('div')
    host.append(element)
    const history = attachGraphHistory(element, engine, { parts: ['pattern'] })
    await attach({ defaultFields: [] })
    finder.open({ nodeIds: ['a1', 'a'] })
    await settle(400)
    await press('Next place')
    await settle(400)
    const names = () => history.getState().steps.map(({ name }) => name)
    // Going through the places is a part of the same step.
    expect(names().at(-1)).toBe('Places like A1 and A')
    const { length } = names()
    history.back()
    await settle(100)
    expect(button('Find pattern').getAttribute('aria-expanded')).toBe('false')
    expect(clear()).toBe('')
    history.forward()
    await settle(400)
    expect(status()).toBe('Place 2 of 7')
    finder.close()
    await settle(400)
    expect(names()).toHaveLength(length + 1)
    expect(names().at(-1)).toBe('Closed the pattern search')
    history()
  })

  it('refuses a second one and wrong options', async () => {
    await attach()
    const element = document.createElement('div')
    const make = (options: object) => () =>
      attachGraphPatternFinder(element, engine, {
        find: findPatternInSlices,
        ...options
      })
    expect(make({})).toThrow('already has a pattern finder')
    finder()
    expect(host.querySelector('button')).toBeNull()
    expect(make({ maxMatches: 0 })).toThrow('whole number from 1')
    const star = createStarSearch()
    expect(make({ shapes: [star, star] })).toThrow('needs an own ID')
    expect(make({})()).toBeTypeOf('function')
  })
})

it('works as a React component, also with a closed group', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const finder = React.createRef<GraphPatternFinderRef>()
  let view: GraphRef<Item, Line> | null = null
  const onMatchChange = vi.fn()
  const root = createRoot(host)
  const renderer = new OnDemandCanvasGraphRenderer<Item, Line>()
  const props = {
    graph,
    renderer,
    groups: [{ id: 'g', label: 'Group', nodeIds: ['b1', 'b2'] }],
    defaultCollapsedGroupIds: ['g']
  }
  // New functions with each render, as in an app that writes them inline.
  const render = () =>
    act(async () => {
      root.render(
        React.createElement(Graph<Item, Line>, {
          ...props,
          onReady: (ready) => (view = ready),
          children: React.createElement(GraphPatternFinder<Item, Line>, {
            ref: finder,
            find: (...input) => findPatternInSlices(...input),
            fields: [{ label: 'Kind', nodeValue: ({ data }) => data?.type }],
            defaultFields: ['Kind'],
            openGroups: true,
            onMatchChange
          })
        })
      )
      await settle(300)
    })
  await render()
  await act(async () => {
    finder.current!.open({ nodeIds: ['a1', 'a'] })
    await settle(300)
  })
  await render()
  expect(boxes()).toEqual(['+ Kind', '+ Edge direction'])
  expect(onMatchChange).toHaveBeenCalledOnce()
  const { matches } = onMatchChange.mock
    .lastCall![0] as GraphPatternFinderChange
  // The nodes in the closed group count as well.
  expect(matches.map(({ nodeIds }) => nodeIds[0])).toContain('b1')
  await act(async () => {
    all('li button')
      .find(({ textContent }) => textContent!.startsWith('B1'))!
      .click()
    await settle()
  })
  await act(async () => button('B1').click())
  await act(async () => {
    await settle(600)
  })
  expect(view!.getEngine()!.getInteractionState().selectedNodeIds).toEqual([
    'b1'
  ])
  await act(async () => root.unmount())
})
