// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, type App } from 'vue'
import {
  createGraphEngine,
  attachGraphSearch,
  groupViewNodeId,
  type GraphEngine
} from '@graphspotlight/engine'
import {
  Graph,
  GraphDetails,
  GraphSearch,
  type GraphProps,
  type GraphRef
} from '@graphspotlight/react'
import {
  Graph as VueGraph,
  GraphDetails as VueDetails,
  GraphSearch as VueSearch
} from '@graphspotlight/vue'

const graph = {
  nodes: ['web', 'api', 'jobs', 'mail', 'stock'].map((id) => ({
    id,
    label: id.toUpperCase()
  })),
  edges: [
    { id: 'web-api', source: 'web', target: 'api', directed: true },
    { id: 'jobs-web', source: 'jobs', target: 'web', directed: true },
    { id: 'web-stock', source: 'web', target: 'stock', label: 'reads' },
    { id: 'api-mail', source: 'api', target: 'mail' }
  ]
}
/** `api` is two closed groups deep, and `web` is in none. */
const groups = [
  { id: 'shop', label: 'Shop' },
  { id: 'core', label: 'Core', parentId: 'shop', nodeIds: ['api', 'jobs'] },
  { id: 'post', label: 'Post', nodeIds: ['mail'] }
]
const structure = {
  groups,
  defaultCollapsedGroupIds: ['shop', 'core', 'post']
}

let host: HTMLElement
let stop: (() => unknown) | undefined
let engine: GraphEngine
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  // Animations end at once.
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduced-motion')
  }))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () =>
      new Proxy(
        {},
        {
          get: (target, name) =>
            Reflect.get(target, name) ??
            (name === 'measureText' ? () => ({ width: 10 }) : () => undefined),
          set: Reflect.set
        }
      ) as never
  )
  host = document.createElement('div')
  document.body.append(host)
})
afterEach(async () => {
  await stop?.()
  stop = undefined
  host.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const shown = () => engine.viewSnapshot().nodes.map(({ id }) => String(id))
const selected = () => engine.getInteractionState().selectedNodeIds
const neighbors = () =>
  Array.from(host.querySelectorAll('[role="region"] li')).map(
    ({ textContent }) => textContent
  )
const find = (text: string) => {
  const input = host.querySelector<HTMLInputElement>('[role="combobox"]')!
  input.value = text
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
  )
}
/** The node is selected, open and in the middle of the picture. */
const arrived = (id: string) =>
  vi.waitFor(
    () => {
      expect(selected()).toEqual([id])
      expect(engine.getViewport().center).toEqual(
        engine.viewSnapshot().nodes.find((node) => node.id === id)?.position
      )
    },
    { timeout: 3000 }
  )

async function showReact(
  props: Partial<GraphProps> = {},
  options: { readonly openGroups?: boolean } = { openGroups: true }
) {
  const ref = React.createRef<GraphRef>()
  const root = createRoot(host)
  await act(async () =>
    root.render(
      React.createElement(
        Graph,
        { graph, ref, ...structure, ...props },
        React.createElement(GraphSearch, options),
        React.createElement(GraphDetails, options)
      )
    )
  )
  stop = () => act(async () => root.unmount())
  engine = ref.current!.getEngine()!
  await ready()
}
async function showVue() {
  const app: App = createApp({
    render: () =>
      h(
        VueGraph,
        {
          graph,
          ...structure,
          onReady: (view: { getEngine(): GraphEngine | null }) =>
            (engine = view.getEngine()!)
        },
        () => [
          h(VueSearch, { openGroups: true }),
          h(VueDetails, { openGroups: true })
        ]
      )
  })
  app.mount(host)
  stop = () => app.unmount()
  await ready()
}
const ready = () =>
  vi.waitFor(
    () =>
      expect(engine.viewSnapshot().nodes.some((node) => node.needsLayout)).toBe(
        false
      ),
    // The first layout loads its code first.
    { timeout: 3000 }
  )

describe.each([
  ['React', () => showReact()],
  ['Vue', showVue]
])('groups that open for a result in %s', (_, show) => {
  beforeEach(show)

  it('leads from the search to a node two groups deep', async () => {
    expect(shown()).not.toContain('api')
    find('api')
    await arrived('api')
    expect(shown()).toEqual(
      expect.arrayContaining(['api', 'jobs', groupViewNodeId('post')])
    )
  })

  it('names the neighbors inside closed groups and leads to them', async () => {
    find('web')
    await arrived('web')
    await vi.waitFor(() =>
      expect(neighbors()).toEqual(['→STOCKreads', '→APIShop', '←JOBSShop'])
    )
    expect(shown()).toContain(groupViewNodeId('shop'))
    host.querySelectorAll<HTMLElement>('[role="region"] li button')[2].click()
    await arrived('jobs')
    // A neighbor in the picture needs no group name.
    await vi.waitFor(() => expect(neighbors()).toEqual(['→WEB']))
  })
})

describe('without open groups', () => {
  it('leads to the closed group by default', async () => {
    await showReact({}, {})
    find('api')
    await arrived(groupViewNodeId('shop'))
    find('web')
    await arrived('web')
    await vi.waitFor(() => expect(neighbors()).toHaveLength(3))
    expect(neighbors().join()).not.toContain('API')
  })

  it.each([
    ['does nothing else', () => undefined, true],
    [
      'selects something else',
      () =>
        engine.setInteractionState({
          ...engine.getInteractionState(),
          selectedNodeIds: ['web']
        }),
      false
    ],
    [
      'presses into the picture',
      () =>
        host.firstElementChild!.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            clientX: 5,
            clientY: 5
          })
        ),
      false
    ]
  ])('waits for the app while a person %s', async (_, act, arrives) => {
    // The app opens the groups only later.
    let open: readonly string[] | undefined
    await showReact({
      collapsedGroupIds: ['shop', 'core', 'post'],
      onCollapsedGroupsChange: (ids) => (open = ids)
    })
    find('api')
    expect(open).toEqual(['post'])
    act()
    engine.setViewGroups({ groups, collapsedGroupIds: open })
    engine.store.updateNodePosition('api', { x: 900, y: 900 })
    engine.store.updateNodePosition('jobs', { x: 950, y: 900 })
    engine.render()
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(shown()).toContain('api')
    expect(selected().includes('api')).toBe(arrives)
  })

  it('leads to the group when nobody can open it', () => {
    engine = createGraphEngine({
      graph: {
        nodes: graph.nodes.map((node, x) => ({
          ...node,
          position: { x, y: 0 }
        })),
        edges: []
      }
    })
    engine.setViewGroups({ groups, collapsedGroupIds: ['shop'] })
    stop = attachGraphSearch(host, engine, { openGroups: true })
    find('api')
    expect(selected()).toEqual([groupViewNodeId('shop')])
    engine.destroy()
  })

  it('asks an app that keeps the list itself', async () => {
    const onCollapsedGroupsChange = vi.fn()
    await showReact({
      collapsedGroupIds: ['shop', 'core', 'post'],
      onCollapsedGroupsChange
    })
    await act(async () => find('api'))
    expect(onCollapsedGroupsChange.mock.calls).toEqual([[['post']]])
    expect(shown()).toContain(groupViewNodeId('shop'))
  })
})
