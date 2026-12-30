// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Point, RawGraph } from '@graphspotlight/core'
import {
  attachGraphChanges,
  attachGraphHistory,
  createGraphEngine,
  type GraphChangeSet,
  type GraphChangesHandle,
  type GraphChangesOptions,
  type GraphEngine
} from '@graphspotlight/engine'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import {
  Graph,
  GraphChanges,
  type GraphChangesRef,
  type GraphRef
} from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  worldToScreen,
  type RenderSnapshot
} from '@graphspotlight/renderer'

interface Service {
  readonly owner: string
  readonly replicas: number
  readonly tags?: readonly string[]
}
type Spec = readonly [id: string, x: number, y: number, data?: Partial<Service>]
const build = (
  nodes: readonly Spec[],
  edges: readonly (readonly [string, string])[],
  names: Readonly<Record<string, string>> = {}
): RawGraph<Service> => ({
  nodes: nodes.map(([id, x, y, data]) => ({
    id,
    label: names[id] ?? id,
    position: { x, y },
    data: { owner: 'Ops', replicas: 2, ...data }
  })),
  edges: edges.map(([source, target]) => ({
    id: `${source}-${target}`,
    source,
    target,
    directed: true
  }))
})
const before = build(
  [
    ['web', 0, 0],
    ['api', 0, 200],
    ['auth', 300, 200],
    ['db', 0, 400],
    ['reports', -300, 400]
  ],
  [
    ['web', 'api'],
    ['web', 'auth'],
    ['api', 'db'],
    ['api', 'reports'],
    ['auth', 'db']
  ]
)
/** Queue is new, reports is gone, api and auth differ. */
const after = build(
  [
    ['web', 0, 0],
    ['api', 0, 200, { owner: 'Platform', replicas: 4 }],
    ['auth', 300, 200],
    ['db', 0, 400],
    ['queue', 300, 400]
  ],
  [
    ['web', 'api'],
    ['web', 'auth'],
    ['api', 'db'],
    ['auth', 'queue']
  ],
  { auth: 'Login' }
)
const settle = (milliseconds = 60) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds))
const all = <T extends HTMLElement>(selector: string) => [
  ...document.querySelectorAll<T>(selector)
]
const button = (name: string) =>
  all<HTMLButtonElement>('button').find(
    (button) =>
      (button.getAttribute('aria-label') ?? spokenText(button)) === name
  )!
const spokenText = (element: Element) =>
  [...element.childNodes]
    .filter(
      (node) =>
        !(node instanceof Element) ||
        node.getAttribute('aria-hidden') !== 'true'
    )
    .map((node) => node.textContent)
    .join('')
const status = () => document.querySelector('[role="status"]')?.textContent
const fields = () =>
  all('dt').map(
    (name) => `${name.textContent}: ${name.nextElementSibling!.textContent}`
  )
const lists = () =>
  Object.fromEntries(
    all('ul').map((list) => [
      list.getAttribute('aria-label'),
      [...list.querySelectorAll('button')].map(({ textContent }) => textContent)
    ])
  )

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
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1200)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(900)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 1200, 900)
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

describe('attachGraphChanges', () => {
  let engine: GraphEngine<Service>
  let control: GraphChangesHandle<Service>
  let reported: (GraphChangeSet | null)[]
  let element: HTMLElement
  const attach = async (
    options: Partial<GraphChangesOptions<Service>> = {}
  ) => {
    control = attachGraphChanges(element, engine, {
      before,
      onChangesChange: (changes) => reported.push(changes),
      ...options
    })
    // The code loads on demand, which takes longer on a busy machine.
    await vi.waitFor(
      () => expect(element.childElementCount).toBeGreaterThan(0),
      5000
    )
    await settle()
  }
  /** What the renderer draws. */
  const picture = (): RenderSnapshot => {
    const render = vi.spyOn(CanvasGraphRenderer.prototype, 'render')
    engine.render()
    const [scene] = render.mock.lastCall!
    render.mockRestore()
    return scene
  }
  const drawn = () => {
    const { nodes, edges } = picture()
    return [
      ...nodes.map(({ id }) => String(id)),
      ...edges
        .filter(({ style }) => style.visible !== false)
        .map(({ sourceKey, targetKey }) => `${sourceKey}>${targetKey}`)
    ].sort()
  }
  const signs = () =>
    Object.fromEntries(
      picture().nodes.flatMap(({ id, style }) =>
        style.badges?.length ? [[id, style.badges.at(-1)!.text]] : []
      )
    )
  const nodeOf = (id: string) => picture().nodes.find((node) => node.id === id)!

  beforeEach(() => {
    reported = []
    element = document.createElement('div')
    host.append(element)
    engine = createGraphEngine({
      graph: after,
      renderer: new CanvasGraphRenderer()
    })
    engine.mount(host)
    engine.render()
  })
  afterEach(() => engine.destroy())

  it('reports and marks what is new, gone and changed', async () => {
    await attach()
    expect(reported).toEqual([
      {
        addedNodeIds: ['queue'],
        removedNodeIds: ['reports'],
        changedNodeIds: ['api', 'auth'],
        addedEdgeIds: ['auth-queue'],
        removedEdgeIds: ['api-reports', 'auth-db'],
        changedEdgeIds: []
      }
    ])
    expect(signs()).toEqual({ queue: '+', reports: '−', api: '≠', auth: '≠' })
    expect(button('Changes, New 2, Removed 3, Changed 2')).toBeDefined()
  })

  it('draws removed items at their old place, without adding them to the data', async () => {
    await attach()
    expect(drawn()).toEqual(
      [
        ...['web', 'api', 'auth', 'db', 'queue', 'reports'],
        ...['web>api', 'web>auth', 'api>db', 'auth>queue'],
        ...['api>reports', 'auth>db']
      ].sort()
    )
    expect(nodeOf('reports').position).toEqual({ x: -300, y: 400 })
    const removed = picture().edges.find(
      ({ targetKey }) => targetKey === 'reports'
    )!
    expect(removed.style.strokeDash?.length).toBeGreaterThan(0)
    const ids = ({ nodes }: { nodes: readonly { id: unknown }[] }) =>
      nodes.map(({ id }) => id)
    expect(ids(engine.snapshot())).not.toContain('reports')
    expect(ids(engine.viewSnapshot())).not.toContain('reports')
    expect(engine.store.getNode('reports')).toBeUndefined()
  })

  it('fades, shows or hides what is the same', async () => {
    await attach({ defaultOpen: true })
    const opacity = () => nodeOf('web').style.opacity
    expect(opacity()).toBeLessThan(0.5)
    expect(nodeOf('api').style.opacity).toBe(1)
    const select = document.querySelector('select')!
    const choose = (value: string) => {
      select.value = value
      select.dispatchEvent(new Event('change'))
    }
    choose('show')
    expect(opacity()).toBe(1)
    choose('hide')
    // The database stays, because a removed edge ends there.
    expect(drawn()).toEqual(
      [
        ...['api', 'auth', 'db', 'queue', 'reports'],
        ...['auth>queue', 'api>reports', 'auth>db']
      ].sort()
    )
    choose('fade')
    expect(drawn()).toContain('web')
  })

  it('switches between the versions with every node in its place', async () => {
    await attach()
    button('Before').click()
    expect(drawn()).toEqual(
      [
        ...before.nodes.map(({ id }) => String(id)),
        ...before.edges.map(({ source, target }) => `${source}>${target}`)
      ].sort()
    )
    expect(signs()).toEqual({})
    const labels = () => picture().labels.map(({ text }) => text)
    expect(labels()).toContain('auth')
    expect(labels()).not.toContain('Login')
    for (const { id, position } of before.nodes)
      expect(nodeOf(String(id)).position).toEqual(position)

    button('After').click()
    expect(drawn()).toEqual(
      [
        ...after.nodes.map(({ id }) => String(id)),
        ...after.edges.map(({ source, target }) => `${source}>${target}`)
      ].sort()
    )
    expect(signs()).toEqual({})
    expect(labels()).toContain('Login')
    expect(button('After').getAttribute('aria-pressed')).toBe('true')
    control.setVersion('both')
    expect(Object.keys(signs())).toHaveLength(4)
  })

  it('makes room for a removed node after a layout and still hides new ones', async () => {
    engine.resize({ width: 420, height: 420 })
    await engine.startLayout(createHierarchicalLayout(), { fitToView: true })
    const isInside = ({ position }: { position: Point | undefined }) => {
      const { x, y } = worldToScreen(engine.getViewport(), position!)
      return x > 0 && y > 0 && x < 420 && y < 420
    }
    const fitted = engine.getViewport()
    await attach({ defaultVersion: 'before' })
    expect(engine.getViewport()).not.toEqual(fitted)
    expect(isInside(nodeOf('reports'))).toBe(true)
    expect(nodeOf('queue')).toBeUndefined()
  })

  it('goes from change to change and names the old and the new values', async () => {
    await attach({ defaultOpen: true })
    expect(lists()).toEqual({
      'New (2)': ['+queue', '+Login → queue'],
      'Removed (3)': ['−reports', '−api → reports', '−auth → db'],
      'Changed (2)': ['≠api', '≠Login']
    })
    button('Next change').click()
    expect(status()).toBe('New: queue, 1 of 7')
    expect(engine.getInteractionState().selectedNodeIds).toEqual(['queue'])
    control.previous()
    expect(status()).toBe('Changed: Login, 7 of 7')
    expect(fields()).toEqual(['Name: auth → Login'])
    control.previous()
    expect(fields()).toEqual(['Owner: Ops → Platform', 'Replicas: 2 → 4'])
    // Nothing in the graph can be selected for a removed node.
    all('button')
      .find(({ textContent }) => textContent === '−reports')!
      .click()
    expect(status()).toBe('Removed: reports, 3 of 7')
    expect(engine.getInteractionState().selectedNodeIds).toEqual([])
  })

  it('names both ends of an edge that has a name of its own', async () => {
    const named = (graph: RawGraph<Service>): RawGraph<Service> => ({
      ...graph,
      edges: graph.edges.map((edge) => ({ ...edge, label: 'HTTP' }))
    })
    engine.replaceGraph(named(after))
    await attach({ before: named(before), defaultOpen: true })
    expect(lists()['New (2)']).toEqual(['+queue', '+Login → queue (HTTP)'])
  })

  it('leaves a version that does not have the change', async () => {
    await attach({ defaultVersion: 'before' })
    control.next()
    expect(status()).toContain('New: queue')
    expect(button('Both').getAttribute('aria-pressed')).toBe('true')
    expect(drawn()).toContain('queue')
  })

  it('shows the change of an item that is selected in the graph', async () => {
    await attach()
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: ['api']
    })
    engine.render()
    expect(fields()).toEqual(['Owner: Ops → Platform', 'Replicas: 2 → 4'])
  })

  it('compares only the wanted fields and formats their values', async () => {
    const fields = vi.fn((item: { type: string; node?: { data?: Service } }) =>
      item.type === 'node' ? { replicas: item.node!.data!.replicas } : null
    )
    await attach({
      fields: fields as GraphChangesOptions<Service>['fields'],
      formatValue: (value, name) =>
        name === 'replicas' ? `${String(value)} copies` : undefined
    })
    control.previous()
    control.previous()
    expect(all('dd').map(({ textContent }) => textContent)).toEqual([
      '2 copies → 4 copies'
    ])
  })

  it('counts changes in a closed group at the group', async () => {
    engine.setViewConfiguration([], {
      groups: [{ id: 'team', label: 'Team', nodeIds: ['auth', 'queue'] }],
      collapsedGroupIds: ['team']
    })
    await attach()
    const team = picture().nodes.find(({ label }) => label === 'Team')!
    expect(team.style.badges?.at(-1)?.text).toMatch(/^≠/)
    control.next()
    expect(status()).toContain('New: queue')
    expect(engine.getInteractionState().selectedNodeIds).toEqual([team.id])
  })

  it('shows a removed node in the panel after a click on it', async () => {
    await attach()
    const at = worldToScreen(engine.getViewport(), { x: -300, y: 400 })
    const press = { clientX: at.x, clientY: at.y, bubbles: true }
    host.dispatchEvent(new PointerEvent('pointerdown', press))
    host.dispatchEvent(new MouseEvent('click', press))
    expect(status()).toBe('Removed: reports, 3 of 7')
    // The graph itself knows nothing there.
    expect(engine.pick(at)?.type).not.toBe('node')
  })

  it('hides removed items that a filter of the app would hide', async () => {
    engine.setViewFilters([
      {
        id: 'no-reports',
        kind: 'node-filter',
        predicate: ({ id }) => id !== 'reports' && id !== 'db'
      }
    ])
    await attach()
    expect(drawn()).not.toContain('reports')
    expect(drawn()).not.toContain('auth>db')
  })

  it('follows new data and keeps where removed nodes were last', async () => {
    await attach()
    engine.updateNodePosition('queue', { x: 700, y: 500 })
    engine.store.removeNode('db')
    await settle(200)
    expect(reported.at(-1)?.removedNodeIds).toEqual(['db', 'reports'])
    expect(nodeOf('db').position).toEqual({ x: 0, y: 400 })
    // Moving a node is no change.
    const count = reported.length
    engine.updateNodePosition('web', { x: 20, y: 0 })
    await settle(200)
    expect(reported).toHaveLength(count)
  })

  it('takes a removed node back at once', async () => {
    await attach()
    const [node] = before.nodes.filter(({ id }) => id === 'reports')
    engine.store.addNode({ ...node!, position: { x: 0, y: 700 } })
    // The comparison waits a moment, and until then the node is there once.
    expect(drawn().filter((id) => id === 'reports')).toHaveLength(1)
    expect(nodeOf('reports').position).toEqual({ x: 0, y: 700 })
    await settle(200)
    expect(reported.at(-1)?.removedNodeIds).toEqual([])
  })

  it('takes a new earlier version, the same one and none', async () => {
    await attach()
    control.update({ before: after })
    expect(document.body.textContent).toContain('No changes')
    expect(Object.keys(signs())).toHaveLength(0)
    control.update({ before: null })
    expect(element.style.display).toBe('none')
    control.update({ before: engine.snapshot() })
    expect(element.style.display).not.toBe('none')
  })

  it('goes back through the history of the graph', async () => {
    await attach()
    const steps = attachGraphHistory(document.createElement('div'), engine, {})
    button('Before').click()
    await settle(700)
    steps.back()
    await settle()
    expect(button('Both').getAttribute('aria-pressed')).toBe('true')
    steps()
  })

  it('reports a faulty earlier version and errors of the app', async () => {
    const onError = vi.fn()
    await attach({
      before: { nodes: [], edges: [{ source: 'a', target: 'b' }] },
      onError
    })
    expect(onError).toHaveBeenCalledTimes(1)
    expect(element.style.display).toBe('none')
    control.update({
      before,
      onError,
      fields: () => {
        throw new Error('no fields')
      }
    })
    expect(onError).toHaveBeenLastCalledWith(new Error('no fields'))
  })

  it('adds more rows to a long list', async () => {
    const many = {
      nodes: Array.from({ length: 250 }, (_, id) => ({
        id: `old ${id}`,
        position: { x: id * 100, y: -500 },
        data: { owner: '', replicas: 0 }
      })),
      edges: []
    }
    await attach({ before: many, defaultOpen: true })
    expect(all('ul button')).toHaveLength(100)
    button('Show more').click()
    expect(all('ul button')).toHaveLength(200)
    button('Show more').click()
    expect(button('Show more')).toBeUndefined()
  })

  it('leaves the graph and the element as they were', async () => {
    const plain = drawn()
    await attach({ defaultUnchanged: 'hide' })
    expect(drawn()).not.toEqual(plain)
    control()
    expect(drawn()).toEqual(plain)
    expect(signs()).toEqual({})
    expect(element.childElementCount).toBe(0)
    expect(element.getAttribute('role')).toBeNull()
    await attach()
    engine.destroy()
    expect(() => {
      control.next()
      control.update({ before: null })
      control()
    }).not.toThrow()
  })

  it('refuses a second control', async () => {
    await attach()
    expect(() =>
      attachGraphChanges(document.createElement('div'), engine, { before })
    ).toThrow('already shows changes')
  })
})

describe('GraphChanges in React', () => {
  it('opens the closed group around a change', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const root = createRoot(host)
    const ref = React.createRef<GraphChangesRef>()
    const graph = React.createRef<GraphRef<Service>>()
    await act(async () => {
      root.render(
        React.createElement(
          Graph<Service>,
          {
            ref: graph,
            graph: after,
            groups: [{ id: 'team', label: 'Team', nodeIds: ['auth', 'queue'] }],
            defaultCollapsedGroupIds: ['team']
          },
          React.createElement(GraphChanges, { ref, before, openGroups: true })
        )
      )
      await settle(200)
    })
    const engine = graph.current!.getEngine()!
    const closed = () =>
      engine.getViewConfiguration().grouping?.collapsedGroupIds
    expect(closed()).toEqual(['team'])
    await act(async () => ref.current!.next())
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false)
    await vi.waitFor(
      () => {
        expect(closed()).toEqual([])
        expect(engine.getInteractionState().selectedNodeIds).toEqual(['queue'])
      },
      { timeout: 3000 }
    )
    root.unmount()
  })

  it('compares through props and a ref', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const root = createRoot(host)
    const ref = React.createRef<GraphChangesRef>()
    const graph = React.createRef<GraphRef<Service>>()
    const onChangesChange = vi.fn()
    const show = (earlier: RawGraph<Service> | null) =>
      act(async () => {
        root.render(
          React.createElement(
            Graph<Service>,
            { ref: graph, graph: after },
            React.createElement(GraphChanges, {
              ref,
              before: earlier,
              onChangesChange
            })
          )
        )
        await settle()
      })
    await show(before)
    await vi.waitFor(
      () => expect(onChangesChange).toHaveBeenCalledTimes(1),
      5000
    )
    await show(before)
    expect(onChangesChange).toHaveBeenCalledTimes(1)
    await act(async () => ref.current!.next())
    expect(
      graph.current!.getEngine()!.getInteractionState().selectedNodeIds
    ).toEqual(['queue'])
    // Exported pictures show the marks, too.
    const svg = graph.current!.exportSvg({ bounds: 'graph' })!.svg
    expect(svg).toContain('reports')
    await show(null)
    expect(onChangesChange).toHaveBeenLastCalledWith(null)
    await act(async () => root.unmount())
  })
})
