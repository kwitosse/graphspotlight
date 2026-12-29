// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { connectNodes } from '@graphspotlight/analytics'
import type { RawGraph } from '@graphspotlight/core'
import {
  attachGraphPathFinder,
  createGraphEngine,
  type GraphEngine,
  type GraphNoPathReason,
  type GraphPath,
  type GraphPathFinderChange,
  type GraphPathFinderHandle,
  type GraphPathFinderOptions,
  type GraphPathFinderTexts
} from '@graphspotlight/engine'
import {
  Graph,
  GraphPathFinder,
  type GraphPathFinderRef,
  type GraphRef
} from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  OnDemandCanvasGraphRenderer
} from '@graphspotlight/renderer'

interface Call {
  readonly milliseconds: number
}
/** web -> api -> db, web -> cache -> queue -> db, and lonely on its own. */
const services: RawGraph<unknown, Call> = {
  nodes: ['web', 'api', 'db', 'cache', 'queue', 'lonely'].map((id, index) => ({
    id,
    label: id,
    position: { x: index * 300, y: (index % 2) * 200 }
  })),
  edges: (
    [
      ['web', 'api', 50],
      ['api', 'db', 50],
      ['web', 'cache', 1],
      ['cache', 'queue', 2],
      ['queue', 'db', 3]
    ] as const
  ).map(([source, target, milliseconds]) => ({
    id: `${source}-${target}`,
    source,
    target,
    directed: true,
    data: { milliseconds }
  }))
}
const settle = (milliseconds = 60) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds))
const all = (selector: string) => [
  ...document.querySelectorAll<HTMLElement>(selector)
]
const button = (name: string) =>
  all('button').find(
    (button) =>
      (button.getAttribute('aria-label') ?? button.textContent) === name
  )!
/** Without the one of each search field. */
const statuses = () =>
  all('[role="status"]')
    .filter((status) => !status.closest('label'))
    .map(({ textContent }) => textContent)
const rows = () => all('ol button').map(({ textContent }) => textContent)
const fields = () =>
  all('input').map((input) => (input as HTMLInputElement).value)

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

describe('attachGraphPathFinder', () => {
  let engine: GraphEngine<unknown, Call>
  let finder: GraphPathFinderHandle<Call>
  let changes: GraphPathFinderChange[]
  const last = (): GraphPath | null | undefined => changes.at(-1)?.path
  const attach = async (options: GraphPathFinderOptions<Call> = {}) => {
    const element = document.createElement('div')
    host.append(element)
    finder = attachGraphPathFinder(element, engine, {
      onPathChange: (change) => changes.push(change),
      ...options
    })
    await settle()
  }
  const select = async (...ids: string[]) => {
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: ids
    })
    engine.render()
    await settle()
  }
  /** What stays clear while everything else fades. */
  const clear = () => {
    const render = vi.spyOn(CanvasGraphRenderer.prototype, 'render')
    engine.render()
    const { interaction } = render.mock.lastCall![0]
    render.mockRestore()
    return [
      ...interaction.highlightedNodeIds,
      ...interaction.highlightedEdgeIds
    ].join(' ')
  }
  beforeEach(() => {
    changes = []
    engine = createGraphEngine({
      graph: services,
      renderer: new CanvasGraphRenderer()
    })
    engine.mount(host)
    engine.render()
  })
  afterEach(() => engine.destroy())

  it('shows the shortest path first and goes through the others', async () => {
    await attach({ sourceId: 'web', targetId: 'db' })
    expect(last()).toEqual({
      nodeIds: ['web', 'api', 'db'],
      edgeIds: ['web-api', 'api-db'],
      weight: 2
    })
    expect(clear()).toBe('web api db web-api api-db')
    expect(statuses()).toEqual(['2 steps', 'Path 1 of 2'])
    expect(rows()).toEqual(['web', 'api', 'db'])
    button('Next path').click()
    expect(last()?.nodeIds).toEqual(['web', 'cache', 'queue', 'db'])
    button('Next path').click()
    expect(last()?.nodeIds).toEqual(['web', 'api', 'db'])
    button('Previous path').click()
    expect(statuses()).toEqual(['3 steps', 'Path 2 of 2'])
  })

  it('takes both ends from clicks in the graph', async () => {
    await attach()
    expect(all('input')).toHaveLength(0)
    button('Find path').click()
    await settle()
    expect(statuses()[0]).toBe('Click a node or type its name.')
    await select('cache')
    expect(fields()).toEqual(['cache', ''])
    await select('db')
    expect(fields()).toEqual(['cache', 'db'])
    expect(last()?.nodeIds).toEqual(['cache', 'queue', 'db'])
    // The path stands. Another click only selects.
    await select('api')
    expect(fields()).toEqual(['cache', 'db'])
  })

  it('starts from the selected node and takes a typed name', async () => {
    await attach()
    await select('web')
    button('Find path').click()
    await settle()
    const target = all('input')[1] as HTMLInputElement
    target.focus()
    target.value = 'que'
    target.dispatchEvent(new Event('input', { bubbles: true }))
    await settle(200)
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    )
    await settle()
    expect(last()?.nodeIds).toEqual(['web', 'cache', 'queue'])
  })

  it('stays quiet when its field goes away after the graph', async () => {
    await attach({ sourceId: 'web', defaultOpen: true })
    const failure = vi.fn((event: Event) => event.preventDefault())
    window.addEventListener('error', failure)
    const field = all('input')[1] as HTMLInputElement
    field.focus()
    // Vue destroys the graph first and then removes the field with the focus.
    engine.destroy()
    field.dispatchEvent(new Event('blur'))
    window.removeEventListener('error', failure)
    expect(failure).not.toHaveBeenCalled()
  })

  it('follows the direction, the weight and the most steps', async () => {
    const options: GraphPathFinderOptions<Call> = {
      sourceId: 'web',
      targetId: 'db',
      onPathChange: (change) => changes.push(change)
    }
    await attach({
      ...options,
      weight: ({ data }) => data!.milliseconds,
      formatWeight: (weight) => `${weight} ms`
    })
    expect(last()).toMatchObject({
      nodeIds: ['web', 'cache', 'queue', 'db'],
      weight: 6
    })
    expect(statuses()[0]).toBe('3 steps · 6 ms')
    finder.update({ ...options, maxSteps: 2 })
    expect(statuses()).toEqual(['2 steps', ''])
    finder.update({ ...options, maxSteps: 1 })
    expect(last()).toBeNull()
    expect(statuses()[0]).toBe(
      'No path between web and db with at most 1 step. The shortest has 2.'
    )
    finder.update({ ...options, direction: 'in' })
    expect(statuses()[0]).toBe(
      'Nothing leads from db to web, but they are connected.'
    )
    button('Swap').click()
    expect(last()?.nodeIds).toEqual(['db', 'api', 'web'])
  })

  it('says why there is no path', async () => {
    const reasons: GraphNoPathReason[] = []
    const labels: GraphPathFinderTexts = {
      noPath: (reason, from, to) => {
        reasons.push(reason)
        return `Kein Weg von ${from} nach ${to}`
      }
    }
    await attach({ sourceId: 'web', targetId: 'lonely', labels })
    expect(reasons.at(-1)).toBe('none')
    expect(statuses()[0]).toBe('Kein Weg von web nach lonely')
    expect(clear()).toBe('')
    finder.open({ targetId: 'db' })
    expect(last()?.nodeIds).toEqual(['web', 'api', 'db'])
    engine.setHiddenItems({ nodeIds: ['api', 'cache'], edgeIds: [] })
    engine.render()
    await settle(200)
    expect(last()).toBeNull()
    expect(reasons.at(-1)).toBe('hidden')
    finder.open({ sourceId: 'db' })
    expect(statuses()[0]).toBe('Choose two different nodes.')
  })

  it('connects more than two nodes', async () => {
    await attach({ sourceId: 'web', targetId: 'db' })
    expect(button('+ Add a node').style.display).toBe('none')
    finder.update({
      sourceId: 'web',
      targetId: 'db',
      connect: connectNodes,
      onPathChange: (change) => changes.push(change)
    })
    button('+ Add a node').click()
    // The path stays while people look for the next node.
    expect(rows()).toEqual(['web', 'api', 'db'])
    expect(fields()).toEqual(['web', 'db', ''])
    await select('queue')
    expect(fields()).toEqual(['web', 'db', 'queue'])
    expect(changes.at(-1)).toEqual({
      sourceId: 'web',
      targetId: 'db',
      moreIds: ['queue'],
      path: null,
      connection: {
        nodeIds: ['web', 'api', 'db', 'queue'],
        edgeIds: ['web-api', 'api-db', 'queue-db'],
        weight: 3,
        parts: [['web', 'db', 'queue']]
      }
    })
    expect(statuses()).toEqual(['3 steps', ''])
    // The chosen ones come first.
    expect(rows()).toEqual(['web', 'db', 'queue', 'api'])
    expect(all('ol')[0]!.textContent).toBe('webdbqueueIn betweenapi')
    expect(clear()).toBe('web api db queue web-api api-db queue-db')
    button('+ Add a node').click()
    await select('lonely')
    expect(statuses()[0]).toBe('Nothing in view connects web with lonely.')
    expect(clear()).toContain('lonely')
    button('Remove: To 3').click()
    button('Remove: To 2').click()
    expect(fields()).toEqual(['web', 'db'])
    expect(last()?.nodeIds).toEqual(['web', 'api', 'db'])
    expect(changes.at(-1)).not.toHaveProperty('connection')
  })

  it('takes more nodes from the app, and closed groups', async () => {
    engine.setViewGroups({
      groups: [{ id: 'store', label: 'Store', nodeIds: ['queue', 'db'] }],
      collapsedGroupIds: ['store']
    })
    engine.render()
    const store = engine
      .viewSnapshot()
      .nodes.find(({ label }) => label === 'Store')!
    await attach({
      sourceId: 'api',
      targetId: 'cache',
      moreIds: [store.id],
      connect: connectNodes,
      weight: ({ data }) => data!.milliseconds
    })
    // It enters the group at two members, which counts as one place.
    expect(changes.at(-1)?.connection).toMatchObject({
      nodeIds: ['api', 'db', 'cache', 'queue'],
      edgeIds: ['api-db', 'cache-queue'],
      weight: 52
    })
    expect(fields()).toEqual(['api', 'cache', 'Store'])
    finder.open({ moreIds: [] })
    expect(changes.at(-1)).not.toHaveProperty('connection')
  })

  it('ends with the panel', async () => {
    await attach({ sourceId: 'web', targetId: 'db' })
    finder.close()
    expect(changes.at(-1)).toEqual({
      sourceId: null,
      targetId: null,
      path: null
    })
    expect(clear()).toBe('')
    // Opened again, it knows its ends.
    finder.open()
    expect(last()?.nodeIds).toEqual(['web', 'api', 'db'])
    finder()
    expect(clear()).toBe('')
    expect(all('button')).toHaveLength(0)
    expect(() => {
      attachGraphPathFinder(document.createElement('div'), engine, {
        maxSteps: 0
      })
    }).toThrow('maxSteps')
  })
})

describe('GraphPathFinder', () => {
  const view: { current: GraphRef | null } = { current: null }
  const finder = React.createRef<GraphPathFinderRef>()
  it('finds paths into closed groups in React and opens them', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const root = createRoot(host)
    const onPathChange = vi.fn<(change: GraphPathFinderChange) => void>()
    const run = (action: () => void) =>
      act(async () => {
        action()
        await settle(400)
      })
    await run(() =>
      root.render(
        React.createElement(
          Graph,
          {
            ref: view,
            graph: services,
            groups: [
              { id: 'inner', label: 'Inner', nodeIds: ['cache', 'queue'] }
            ],
            defaultCollapsedGroupIds: ['inner']
          } as never,
          React.createElement(GraphPathFinder, {
            ref: finder,
            openGroups: true,
            onPathChange
          })
        )
      )
    )
    await run(() =>
      finder.current!.open({ sourceId: 'web', targetId: 'queue' })
    )
    expect(onPathChange.mock.lastCall![0].path?.nodeIds).toEqual([
      'web',
      'cache',
      'queue'
    ])
    expect(rows()).toEqual(['web', 'cacheInner', 'queueInner'])
    const engine = view.current!.getEngine()!
    const render = vi.spyOn(OnDemandCanvasGraphRenderer.prototype, 'render')
    engine.render()
    expect(
      render.mock.lastCall![0].interaction.highlightedNodeIds
    ).toHaveLength(2)
    await run(() => all('ol button')[1]!.click())
    // React renders the open group when the first `act` ends.
    await run(() => {})
    expect(engine.viewSnapshot().nodes.map(({ id }) => id)).toContain('cache')
    expect(rows()).toEqual(['web', 'cache', 'queue'])
    await run(() => finder.current!.close())
    expect(onPathChange.mock.lastCall![0].path).toBeNull()
    await run(() => root.unmount())
  })

  it('leaves together with a graph that shows a path', async () => {
    const root = createRoot(host)
    const run = async (work: () => void) => {
      await act(async () => work())
      await act(() => settle())
    }
    await run(() =>
      root.render(
        React.createElement(
          Graph,
          { graph: services } as never,
          React.createElement(GraphPathFinder, {
            sourceId: 'web',
            targetId: 'db'
          })
        )
      )
    )
    expect(rows()).toEqual(['web', 'api', 'db'])
    await run(() => root.unmount())
    expect(host.childNodes).toHaveLength(0)
  })
})
