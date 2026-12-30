// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  attachDisabledItems,
  attachGraphMergedEdges,
  createGraphEngine,
  getSelectMenuItems,
  type GraphEngine,
  type GraphMenuTarget,
  type GraphSelectMenuOptions
} from '@graphspotlight/engine'
import {
  Graph,
  GraphContextMenu,
  type GraphMenuEntry
} from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

interface Service {
  readonly team?: string
  readonly type?: string
  readonly critical?: boolean
  readonly port?: number
  readonly note?: string
}
interface Call {
  readonly protocol: string
}
const service = (id: string, x: number, data: Service) => ({
  id,
  position: { x, y: 0 },
  data
})
const graph = {
  nodes: [
    service('web', 0, { team: 'Shop', type: 'app', port: 80, note: 'a' }),
    service('api', 100, { team: 'Shop', type: 'service', port: 80 }),
    service('pay', 200, { team: 'Money', type: 'service', critical: true }),
    service('db', 300, { team: 'Money', type: 'database', critical: true }),
    service('log', 400, { team: 'Shop', type: 'service' })
  ],
  edges: [
    ['e1', 'web', 'api', 'calls', 'http'],
    ['e2', 'api', 'pay', 'calls', 'grpc'],
    ['e3', 'pay', 'db', 'reads', 'sql'],
    ['e4', 'pay', 'db', 'writes', 'sql']
  ].map(([id, source, target, label, protocol]) => ({
    id: id!,
    source: source!,
    target: target!,
    label: label!,
    data: { protocol: protocol! }
  }))
}
type Engine = GraphEngine<Service, Call>

let host: HTMLElement
let engine: Engine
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
  host = document.createElement('div')
  document.body.append(host)
  engine = createGraphEngine<Service, Call>({
    graph,
    renderer: new CanvasGraphRenderer()
  })
  engine.mount(host)
})
afterEach(() => {
  engine.destroy()
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const at = (id: string): GraphMenuTarget<Service, Call> => {
  const { nodes, edges } = engine.viewSnapshot()
  const node = nodes.find(({ key }) => key === id)
  if (node) return { type: 'node', node }
  const edge = edges.find(({ key }) => key === id)!
  return { type: 'edge', edge, source: undefined, target: undefined }
}
const canvas = { type: 'canvas', position: { x: 0, y: 0 } } as const
const items = (
  target: GraphMenuTarget<Service, Call>,
  options?: GraphSelectMenuOptions<Service, Call>
) => getSelectMenuItems(engine, target, options)
const labels = (...of: Parameters<typeof items>) =>
  items(...of).map(({ label }) => label)
const choose = (label: string, target: GraphMenuTarget<Service, Call>) =>
  items(target)
    .find((item) => item.label === label)!
    .onSelect()
const selected = () => engine.getInteractionState()
const select = (nodeIds: string[], edgeIds: string[] = []) =>
  engine.setInteractionState({
    selectedNodeIds: nodeIds,
    selectedEdgeIds: edgeIds
  })

describe('getSelectMenuItems', () => {
  it('offers what others have in common, the kind first', () => {
    expect(labels(at('api'))).toEqual([
      'Select with neighbors',
      'Select all 3 with Type: service',
      'Select all 3 with Team: Shop'
    ])
    // Nobody else is an app or has this note, and a port is no kind.
    expect(labels(at('web'))).toEqual([
      'Select with neighbors',
      'Select all 3 with Team: Shop'
    ])
    choose('Select all 3 with Type: service', at('api'))
    expect(selected().selectedNodeIds).toEqual(['api', 'pay', 'log'])
  })

  it('starts from the whole selection', () => {
    select(['web', 'pay'], ['e1'])
    expect(labels(at('pay'))).toEqual([
      'Select with neighbors',
      'Select all 4 with the same Type'
    ])
    choose('Select with neighbors', at('pay'))
    expect(selected().selectedNodeIds).toEqual(['web', 'api', 'pay', 'db'])
    expect(selected().selectedEdgeIds).toEqual([])
    // A node outside of the selection counts alone.
    expect(labels(at('log'))).toContain('Select all 3 with Team: Shop')
    expect(labels(at('log'))).not.toContain('Select with neighbors')
  })

  it('selects edges like this one, also inside a merged line', () => {
    expect(labels(at('e1'))).toEqual(['Select all 2 with Label: calls'])
    expect(labels(at('e3'))).toEqual(['Select all 2 with Protocol: sql'])
    choose('Select all 2 with Label: calls', at('e1'))
    expect(selected().selectedEdgeIds).toEqual(['e1', 'e2'])

    attachGraphMergedEdges(engine)
    const line = engine.viewSnapshot().edges[2]!
    expect(
      labels(at(line.key), {
        fields: [
          {
            label: 'Group',
            edgeValue: ({ id }) => (id === 'e2' || id === 'e4' ? 'x' : id)
          }
        ]
      })
    ).toEqual(['Select all 2 with the same Group'])
  })

  it('takes fields and texts of the app', () => {
    const options: GraphSelectMenuOptions<Service, Call> = {
      fields: [
        {
          label: 'Port',
          nodeValue: ({ data }) => data?.port,
          formatValue: (value) => `:${value}`
        },
        { label: 'Protocol', edgeValue: ({ data }) => data?.protocol }
      ],
      labels: {
        similar: (count, field, value) => `${count} mit ${field} ${value}`,
        neighbors: 'Mit Nachbarn',
        all: 'Alles',
        invert: 'Umkehren'
      }
    }
    expect(labels(at('web'), options)).toEqual([
      'Mit Nachbarn',
      '2 mit Port :80'
    ])
    expect(labels(at('e3'), options)).toEqual(['2 mit Protocol sql'])
    select(['web'])
    expect(labels(canvas, options)).toEqual(['Alles', 'Umkehren'])
  })

  it('selects all or the other nodes from the background', () => {
    expect(labels(canvas)).toEqual(['Select all'])
    select(['web', 'api'])
    choose('Invert selection', canvas)
    expect(selected().selectedNodeIds).toEqual(['pay', 'db', 'log'])
    choose('Select all', canvas)
    expect(selected().selectedNodeIds).toHaveLength(5)
    expect(labels(canvas)).toEqual([])
  })

  it('leaves hidden and disabled nodes out', () => {
    engine.hideItems({ nodeIds: ['log'] })
    expect(labels(at('api'))).toContain('Select all 2 with Type: service')
    attachDisabledItems(engine, { node: ({ id }) => id === 'pay' })
    expect(labels(at('api'))).not.toContain('Select all 2 with Type: service')
    choose('Select with neighbors', at('api'))
    expect(selected().selectedNodeIds).toEqual(['web', 'api'])
    choose('Select all', canvas)
    expect(selected().selectedNodeIds).toEqual(['web', 'api', 'db'])
  })

  it('leaves out closed groups and shortens long values', () => {
    engine.setViewGroups({
      groups: [{ id: 'money', label: 'Money', nodeIds: ['pay', 'db'] }],
      collapsedGroupIds: ['money']
    })
    const group = engine.viewSnapshot().nodes.find(({ data }) => !data)!
    expect(labels(at(group.key))).toEqual(['Select with neighbors'])
    const long = 'x'.repeat(50)
    const [, entry] = labels(at('web'), {
      fields: [{ label: 'Id', nodeValue: () => long }]
    })
    expect(entry).toBe(`Select all 3 with Id: ${'x'.repeat(31)}…`)
  })
})

it('reports the selection to the app that keeps it', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const onSelectionChange = vi.fn()
  let entries: readonly GraphMenuEntry[] = []
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(
      createElement(
        Graph<Service, Call>,
        { graph, selectedNodeIds: ['web'], onSelectionChange },
        createElement(GraphContextMenu<Service, Call>, {
          items: (target, of) => (entries = getSelectMenuItems(of, target))
        })
      )
    )
  })
  container
    .querySelector('canvas')!
    .dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    )
  const [all] = entries as ReturnType<typeof getSelectMenuItems>
  await act(async () => all!.onSelect())
  expect(onSelectionChange).toHaveBeenCalledTimes(1)
  expect(onSelectionChange.mock.calls[0]![0].selectedNodeIds).toHaveLength(5)
  await act(async () => root.unmount())
})
