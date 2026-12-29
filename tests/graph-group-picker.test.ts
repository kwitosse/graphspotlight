// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import {
  attachGraphContextMenu,
  attachGraphGroupPicker,
  attachGraphHistory,
  captureSavedView,
  createGraphEngine,
  getGroupMenuItems,
  groupViewNodeId,
  restoreSavedView,
  type GraphEngine,
  type GraphGroupField,
  type GraphGroupingChoice,
  type GraphGroupMenuTexts,
  type GraphGroupPickerHandle,
  type GraphGroupPickerOptions,
  type GraphGroupPickerTexts,
  type GraphOwnGroup
} from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

interface Service {
  readonly team?: string
  readonly region?: string
}
const node = (
  id: string,
  x: number,
  team?: string,
  region?: string
): RawGraph<Service>['nodes'][number] => ({
  id,
  label: id.toUpperCase(),
  data: { team, region },
  position: { x, y: (x * 7) % 200 }
})
const services: RawGraph<Service> = {
  nodes: [
    node('web', 0, 'Shop', 'EU'),
    node('pay', 70, 'Money', 'EU'),
    node('cart', 140, 'Shop', 'US'),
    node('bank', 210, 'Money', 'EU'),
    node('find', 280, 'Shop', 'EU'),
    node('old', 350)
  ],
  edges: [
    { source: 'web', target: 'cart' },
    { source: 'cart', target: 'pay' },
    { source: 'pay', target: 'bank' },
    { source: 'web', target: 'find' },
    { source: 'old', target: 'web' }
  ]
}
const fields: GraphGroupField<Service>[] = [
  { label: 'Team', nodeValue: ({ data }) => data?.team },
  {
    id: 'region',
    label: 'Region',
    nodeValue: ({ data }) => data?.region,
    formatValue: (value) => `Region ${value}`
  }
]

let engine: GraphEngine<Service>
let element: HTMLElement
let host: HTMLElement
beforeEach(() => {
  host = document.createElement('div')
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
  // Without movement, a layout is in place as soon as it is ready.
  vi.stubGlobal('matchMedia', (media: string) => ({
    matches: media.includes('reduced-motion')
  }))
  engine = createGraphEngine({
    graph: services,
    renderer: new CanvasGraphRenderer<Service>()
  })
  engine.mount(host)
})
afterEach(() => {
  engine.destroy()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

/** Layouts are done and the picture is drawn. */
async function settle(): Promise<void> {
  await vi.dynamicImportSettled()
  await vi.waitFor(() =>
    expect(engine.getDiagnostics().runtime.activeLayouts).toBe(0)
  )
  await new Promise((resolve) => setTimeout(resolve))
  engine.render()
}
const attach = (
  more: Partial<GraphGroupPickerOptions<Service>> = {}
): GraphGroupPickerHandle<Service> =>
  attachGraphGroupPicker(element, engine, { fields, ...more })
/** Names of the groups with their nodes, inner groups in brackets. */
const groups = () => {
  const { groups = [] } = engine.getViewConfiguration().grouping ?? {}
  const show = (parentId?: string): string[] =>
    groups
      .filter((group) => group.parentId === parentId)
      .map(({ id, label, nodeIds = [] }) =>
        `${label}: ${[...nodeIds, ...show(id).map((inner) => `(${inner})`)].join(' ')}`.trim()
      )
  return show()
}
const places = () =>
  engine.snapshot().nodes.map(({ position }) => ({ ...position! }))
const menus = () => [...element.querySelectorAll('select')]
const choose = (menu: number, value: string) => {
  menus()[menu]!.value = value
  menus()[menu]!.dispatchEvent(new Event('change'))
}
const button = (name: string) =>
  [...element.querySelectorAll('button')].find(
    ({ textContent }) => textContent === name
  )!
const isShown = (part: Element) =>
  part.closest<HTMLElement>('[style*="display: none"]') === null
const select = (...ids: string[]) =>
  engine.setInteractionState({
    ...engine.getInteractionState(),
    selectedNodeIds: ids
  })
const onNode = (id: string, texts?: GraphGroupMenuTexts) => {
  const found = engine.viewSnapshot().nodes.find((node) => node.key === id)!
  return getGroupMenuItems(engine, { type: 'node', node: found }, texts)
}
const run = (id: string, label: string) => {
  const entry = onNode(id).find((item) => item.label === label)
  expect(onNode(id).map((item) => item.label)).toContain(label)
  entry!.onSelect()
}

describe('attachGraphGroupPicker', () => {
  it('says what a choice did', async () => {
    const said = () => element.querySelector('[role="status"]')!.textContent
    const picker = attach({ defaultGrouping: { groupBy: ['region'] } })
    await settle()
    // Nobody asked for this one.
    expect(said()).toBe('')
    choose(0, 'Team')
    await settle()
    expect(said()).toBe('2 groups, all open')
    button('Close all').click()
    await settle()
    expect(said()).toBe('2 groups, all closed')
    picker.update({
      fields,
      labels: { result: (count, closed) => `${count} Gruppen, ${closed} zu` }
    })
    button('Open all').click()
    await settle()
    expect(said()).toBe('2 Gruppen, 0 zu')
    choose(0, '')
    await settle()
    expect(said()).toBe('0 Gruppen, 0 zu')
  })

  it('groups by one field, then by a second one, and brings the graph back', async () => {
    const before = places()
    const onGroupingChange = vi.fn()
    const picker = attach({ onGroupingChange })
    expect(groups()).toEqual([])
    expect(isShown(button('Close all'))).toBe(false)
    select('web')

    choose(0, 'Team')
    await settle()
    expect(groups()).toEqual(['Money: pay bank', 'Shop: web cart find'])
    expect(places()).not.toEqual(before)
    expect(isShown(button('Close all'))).toBe(true)

    choose(1, 'region')
    await settle()
    expect(groups()).toEqual([
      'Money: (Region EU: pay bank)',
      'Shop: (Region EU: web find) (Region US: cart)'
    ])
    expect(engine.getInteractionState().selectedNodeIds).toEqual(['web'])
    expect(onGroupingChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ groupBy: ['Team', 'region'] })
    )

    choose(0, '')
    await settle()
    expect(groups()).toEqual([])
    expect(places()).toEqual(before)
    picker()
    expect(element.children).toHaveLength(0)
  })

  it('brings back the camera that the grouped layout had moved', async () => {
    engine.setViewport({ center: { x: 60, y: 40 }, zoom: 0.8 })
    engine.render()
    attach()
    choose(0, 'Team')
    await settle()
    expect(engine.getViewport().zoom).not.toBe(0.8)
    choose(0, '')
    await settle()
    expect(engine.getViewport()).toMatchObject({
      center: { x: 60, y: 40 },
      zoom: 0.8
    })
  })

  it('opens and closes all groups', async () => {
    attach({ defaultGrouping: { groupBy: ['Team', 'region'] } })
    await settle()
    button('Close all').click()
    await settle()
    expect(engine.viewSnapshot().nodes).toHaveLength(3)
    expect(button('Close all').getAttribute('aria-disabled')).toBe('true')
    button('Open all').click()
    await settle()
    expect(engine.viewSnapshot().nodes).toHaveLength(6)
  })

  it('puts new and changed nodes into their groups', async () => {
    attach({ defaultGrouping: { groupBy: ['Team'] } })
    await settle()
    engine.loadGraph({
      ...services,
      nodes: [
        ...services.nodes.filter(({ id }) => id !== 'pay'),
        node('chat', 400, 'Help')
      ],
      edges: []
    })
    await settle()
    expect(groups()).toEqual([
      'Help: chat',
      'Money: bank',
      'Shop: web cart find'
    ])
  })

  it('takes the fields of a style picker, translates and reports errors', async () => {
    const labels: Required<GraphGroupPickerTexts> = {
      group: 'Gruppen',
      groupBy: 'Gruppieren nach',
      thenBy: 'Dann nach',
      none: 'Nichts',
      openAll: 'Alle öffnen',
      closeAll: 'Alle schließen',
      ownGroups: (count) => `${count} eigene`,
      ungroup: 'Auflösen'
    }
    const onError = vi.fn()
    const broken = new Error('broken')
    const picker = attach({
      labels,
      onError,
      fields: [
        ...fields,
        { label: 'Rate', edgeValue: () => 1 } as GraphGroupField<Service>,
        {
          label: 'Broken',
          nodeValue() {
            throw broken
          }
        }
      ]
    })
    expect(element.getAttribute('aria-label')).toBe('Gruppen')
    expect([...menus()[0]!.options].map(({ text }) => text)).toEqual([
      'Nichts',
      'Team',
      'Region',
      'Broken'
    ])
    choose(0, 'Broken')
    expect(onError).toHaveBeenCalledWith(broken)
    picker.setGrouping({
      ownGroups: [{ id: 'a', label: 'A', nodeIds: ['web', 'old'] }]
    })
    expect(element.textContent).toContain('1 eigene')
    button('Auflösen').click()
    expect(picker.getGrouping().ownGroups).toEqual([])
    expect(() => attach()).toThrow('already has a group picker')
    expect(() => picker.setGrouping({ groupBy: 'Team' as never })).toThrow(
      'This is not a grouping'
    )
  })
})

describe('getGroupMenuItems', () => {
  it('groups a selection, asks for a name and takes the group apart', async () => {
    select('web', 'old')
    run('web', 'Group 2 selected')
    await settle()
    const field = host.querySelector('input')!
    expect(field.getAttribute('aria-label')).toBe('Group name')
    expect(field.value).toBe('Group 1')
    field.value = 'Entry'
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    await settle()
    expect(host.querySelector('input')).toBeNull()
    expect(groups()).toEqual(['Entry: web old'])
    // The same nodes are a group already.
    expect(onNode('web').map(({ label }) => label)).toEqual([])
    select()
    run('old', 'Ungroup Entry')
    await settle()
    expect(groups()).toEqual([])
  })

  it('nests a group from a selection where it fits', async () => {
    const picker = attach({ defaultGrouping: { groupBy: ['Team'] } })
    await settle()
    select('web', 'cart')
    run('web', 'Group 2 selected')
    await settle()
    expect(groups()).toEqual([
      'Money: pay bank',
      'Shop: find (Group 1: web cart)'
    ])
    // A whole group and a part of another one.
    select('pay', 'bank', 'find')
    run('pay', 'Group 3 selected')
    await settle()
    expect(groups()).toEqual([
      'Shop: (Group 1: web cart)',
      'Group 2: find (Money: pay bank)'
    ])
    const own: readonly GraphOwnGroup[] = picker.getGrouping().ownGroups
    expect(own.map(({ id }) => id)).toEqual(['own-1', 'own-2'])
  })

  it('works on closed groups, and renames and ungroups those of a field', async () => {
    attach({ defaultGrouping: { groupBy: ['Team'] } })
    await settle()
    button('Close all').click()
    await settle()
    const money = groupViewNodeId('Team=Money')
    run(money, 'Rename group Money')
    await settle()
    const field = host.querySelector('input')!
    field.value = 'Finance'
    field.dispatchEvent(new Event('blur'))
    await settle()
    select(money, 'old')
    run(money, 'Group 2 selected')
    await settle()
    expect(groups()).toEqual([
      'Shop: web cart find',
      'Group 1: old (Finance: pay bank)'
    ])
    const texts: GraphGroupMenuTexts = {
      rename: (name) => `${name} umbenennen`,
      ungroup: (name) => `${name} auflösen`,
      groupSelected: (count) => `${count} gruppieren`,
      newGroup: (count) => `Gruppe ${count}`,
      name: 'Name der Gruppe'
    }
    select()
    const shop = groupViewNodeId('Team=Shop')
    const entries = onNode(shop, texts)
    expect(entries.map(({ label }) => label)).toEqual([
      'Shop umbenennen',
      'Shop auflösen'
    ])
    entries[1]!.onSelect()
    await settle()
    expect(groups()).toEqual(['Group 1: old (Finance: pay bank)'])
  })

  it('keeps the groups of the app and changes them as well', async () => {
    engine.setViewGroups({
      groups: [{ id: 'app', label: 'App', nodeIds: ['web', 'cart', 'find'] }]
    })
    await settle()
    select('web', 'cart')
    run('web', 'Group 2 selected')
    await settle()
    expect(groups()).toEqual(['App: find (Group 1: web cart)'])
    select()
    run('find', 'Ungroup App')
    await settle()
    expect(groups()).toEqual(['Group 1: web cart'])
    run('web', 'Ungroup Group 1')
    await settle()
    expect(groups()).toEqual([])
  })

  it('offers the box at a point of the background', async () => {
    attach({ defaultGrouping: { groupBy: ['Team'] } })
    await settle()
    const [bank] = engine
      .viewSnapshot()
      .nodes.filter(({ key }) => key === 'bank')
    const labels: string[] = []
    const menu = attachGraphContextMenu(engine, {
      items: (target, source) => {
        labels.push(
          ...getGroupMenuItems(source, target).map(({ label }) => label)
        )
        return []
      }
    })
    expect(
      getGroupMenuItems(engine, {
        type: 'canvas',
        position: bank!.position!
      }).map(({ label }) => label)
    ).toEqual(['Rename group Money', 'Ungroup Money'])
    menu()
  })
})

describe('grouping with other controls', () => {
  it('goes back and forward in the history with the same picture', async () => {
    const before = places()
    const bar = document.createElement('div')
    const history = attachGraphHistory(bar, engine)
    const picker = attach()
    await settle()
    choose(0, 'Team')
    await settle()
    const grouped = places()
    picker.setGrouping({ groupBy: ['region'] })
    await settle()
    select('web', 'old')
    await settle()
    run('web', 'Group 2 selected')
    await settle()
    const names = () => history.getState().steps.map(({ name }) => name)
    expect(names()).toEqual([
      'Start',
      'Grouped: Region',
      'Selected 2 items',
      'Grouped: Group 1'
    ])
    history.goTo(0)
    await settle()
    expect(groups()).toEqual([])
    expect(places()).toEqual(before)
    history.goTo(1)
    await settle()
    expect(picker.getGrouping().groupBy).toEqual(['region'])
    choose(0, 'Team')
    await settle()
    expect(places()).toEqual(grouped)
  })

  it('comes back with a saved view, without another layout', async () => {
    const picker = attach()
    choose(0, 'Team')
    await settle()
    select('web', 'cart')
    run('web', 'Group 2 selected')
    await settle()
    const saved = JSON.parse(JSON.stringify(captureSavedView(engine)))
    const [shown, at] = [groups(), places()]
    const choice: GraphGroupingChoice = picker.getGrouping()
    picker.setGrouping({ groupBy: [], ownGroups: [] })
    await settle()
    expect(groups()).toEqual([])

    restoreSavedView(engine, saved)
    engine.render()
    await settle()
    expect(picker.getGrouping()).toEqual(choice)
    expect(menus()[0]!.value).toBe('Team')
    expect(groups()).toEqual(shown)
    expect(places()).toEqual(at)
  })
})
