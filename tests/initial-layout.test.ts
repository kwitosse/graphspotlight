import { describe, expect, it, vi } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import {
  createGraphEngine,
  frameInitialGraph,
  startInitialLayout
} from '@graphspotlight/engine'
import {
  updateGraphPresentation,
  type GraphPresentation
} from '@graphspotlight/engine/internal'

const element = (tagName: string) => ({
  tagName,
  style: { visibility: '' },
  hasAttribute: () => false
})

function mounted(pick: () => null = () => null) {
  const canvas = element('CANVAS')
  const legend = element('ASIDE')
  const engine = createGraphEngine({
    graph: { nodes: [{ id: 'a' }, { id: 'b' }], edges: [] },
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      pick,
      render() {}
    },
    resizeObserverFactory: null
  })
  engine.mount({
    clientWidth: 400,
    clientHeight: 300,
    children: [canvas, legend]
  } as unknown as HTMLElement)
  return { canvas, legend, engine }
}

it('hides the drawing, not the app, until the nodes have positions', async () => {
  const { canvas, legend, engine } = mounted()
  const job = startInitialLayout(engine)!
  expect(canvas.style.visibility).toBe('hidden')
  expect(legend.style.visibility).toBe('')
  await job.finished
  expect(canvas.style.visibility).toBe('')
  expect(engine.snapshot().nodes.every((node) => node.position)).toBe(true)
  engine.destroy()
})

it('starts again when the graph or the node sizes change meanwhile', async () => {
  const { canvas, engine } = mounted()
  const job = startInitialLayout(engine)!
  engine.store.addNode({ id: 'c' })
  expect(canvas.style.visibility).toBe('hidden')
  expect(await job.finished).toMatchObject({ appliedNodeCount: 3 })
  expect(engine.snapshot().nodes.every((node) => node.position)).toBe(true)
  engine.destroy()
})

it('ends quietly when the application places the nodes itself', async () => {
  const { canvas, engine } = mounted()
  const job = startInitialLayout(engine)!
  await engine.startLayout({
    name: 'own',
    run: ({ nodes }) => ({
      positions: nodes.map(({ id, key }, index) => ({
        id,
        key,
        position: { x: index * 500, y: 0 }
      })),
      bounds: null
    })
  }).finished
  expect(await job.finished).toBeNull()
  expect(canvas.style.visibility).toBe('')
  expect(engine.snapshot().nodes[1].position).toEqual({ x: 500, y: 0 })
  engine.destroy()
})

it('picks nothing while the nodes are hidden', async () => {
  const pick = vi.fn(() => null)
  const { engine } = mounted(pick)
  const job = startInitialLayout(engine)!
  engine.pick({ x: 200, y: 150 })
  expect(pick).not.toHaveBeenCalled()
  await job.finished
  engine.pick({ x: 200, y: 150 })
  expect(pick).toHaveBeenCalled()
  engine.destroy()
})

it('asks for a new layout when separately placed groups are shown together', async () => {
  const { engine } = mounted()
  engine.loadGraph({ nodes: ['a1', 'a2', 'b1', 'b2'].map((id) => ({ id })) })
  const group = (name: string): GraphPresentation => ({
    viewFilters: [
      {
        id: name,
        kind: 'node-filter',
        predicate: ({ id }) => String(id).startsWith(name)
      }
    ]
  })
  const [all, a, b] = [{}, group('a'), group('b')]
  const needsLayout = (from: GraphPresentation, to: GraphPresentation) =>
    updateGraphPresentation(engine, from, to).needsLayout
  const arrange = () =>
    startInitialLayout(engine, { rearrange: true })!.finished

  expect(needsLayout(all, a)).toBe(true)
  await arrange()
  expect(needsLayout(a, b)).toBe(true)
  await arrange()
  expect(needsLayout(b, a)).toBe(false)
  expect(needsLayout(a, all)).toBe(true)
  await arrange()
  // One layout placed them all, so hiding and showing keeps their places.
  expect(needsLayout(all, b)).toBe(false)
  expect(needsLayout(b, all)).toBe(false)
  engine.destroy()
})

it('shows the drawing again when the initial layout is cancelled', async () => {
  const { canvas, engine } = mounted()
  const job = startInitialLayout(engine)!
  job.cancel()
  await job.finished.catch(() => {})
  expect(canvas.style.visibility).toBe('')
  engine.destroy()
})

it('keeps the drawing hidden while a newer initial layout runs', async () => {
  const { canvas, engine } = mounted()
  const placedWhenShown: boolean[] = []
  Object.defineProperty(canvas.style, 'visibility', {
    set(value: string) {
      if (value === '')
        placedWhenShown.push(
          engine.snapshot().nodes.every((node) => node.position)
        )
    }
  })
  const first = startInitialLayout(engine)!
  engine.loadGraph({ nodes: [{ id: 'c' }, { id: 'd' }], edges: [] })
  const second = startInitialLayout(engine)!
  await first.finished.catch(() => {})
  await second.finished
  expect(placedWhenShown).toEqual([true])
  engine.destroy()
})

describe('frameInitialGraph', () => {
  const far = [
    { id: 'a', position: { x: 5000, y: 4000 } },
    { id: 'b', position: { x: 5300, y: 4100 } }
  ]
  function shown(
    nodes: readonly { id: string; position?: { x: number; y: number } }[],
    size = { clientWidth: 400, clientHeight: 300 },
    options: Partial<Parameters<typeof createGraphEngine>[0]> = {}
  ) {
    const host = { ...size, children: [] }
    const engine = createGraphEngine({
      graph: { nodes, edges: [] },
      renderer: {
        mount() {},
        unmount() {},
        resize() {},
        pick: () => null,
        render() {}
      },
      resizeObserverFactory: null,
      ...options
    })
    engine.mount(host as unknown as HTMLElement)
    return { engine, host }
  }
  const visible = (engine: ReturnType<typeof shown>['engine']) => {
    const { center, zoom, width, height } = engine.getViewport()
    return engine
      .viewSnapshot()
      .nodes.filter(
        ({ position }) =>
          position &&
          Math.abs(position.x - center.x) * zoom <= width / 2 &&
          Math.abs(position.y - center.y) * zoom <= height / 2
      ).length
  }

  it('brings a graph into view that would be off screen', () => {
    const { engine } = shown(far)
    expect(visible(engine)).toBe(0)
    expect(frameInitialGraph(engine).pending).toBe(false)
    expect(visible(engine)).toBe(2)
    expect(engine.getViewport().zoom).toBeLessThanOrEqual(1.25)
  })

  it('shows the whole graph when only a part of it is visible', () => {
    const { engine } = shown([{ id: 'c', position: { x: 10, y: 0 } }, ...far])
    expect(visible(engine)).toBe(1)
    expect(frameInitialGraph(engine).pending).toBe(false)
    expect(visible(engine)).toBe(3)
  })

  it('centers a graph that starts at the top left', () => {
    const { engine } = shown([
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 150, y: 100 } }
    ])
    frameInitialGraph(engine)
    const { center } = engine.getViewport()
    expect(center.x).toBeCloseTo(75)
    expect(center.y).toBeCloseTo(50)
  })

  it('follows an explicit fitToView', () => {
    const nodes = [{ id: 'c', position: { x: 10, y: 0 } }, ...far]
    const always = shown(nodes).engine
    frameInitialGraph(always, { fitToView: { padding: { left: 40 } } })
    expect(visible(always)).toBe(3)
    const never = shown(far).engine
    expect(frameInitialGraph(never, { fitToView: false }).pending).toBe(false)
    expect(visible(never)).toBe(0)
  })

  it('waits for nodes, then frames only once', () => {
    const { engine } = shown([])
    const framing = frameInitialGraph(engine)
    engine.render()
    expect(framing.pending).toBe(true)
    engine.loadGraph({ nodes: far, edges: [] })
    engine.render()
    expect(framing.pending).toBe(false)
    expect(visible(engine)).toBe(2)
    engine.loadGraph({
      nodes: [{ id: 'z', position: { x: -9000, y: 0 } }],
      edges: []
    })
    engine.render()
    expect(visible(engine)).toBe(0)
  })

  it('waits while filters hide every node', () => {
    const { engine } = shown(far, undefined, {
      viewFilters: [{ id: 'none', kind: 'node-filter', predicate: () => false }]
    })
    const framing = frameInitialGraph(engine)
    engine.render()
    expect(framing.pending).toBe(true)
    engine.setViewFilters([])
    engine.render()
    expect(visible(engine)).toBe(2)
  })

  it('waits until the host has room', () => {
    const { engine, host } = shown(far, { clientWidth: 0, clientHeight: 0 })
    const framing = frameInitialGraph(engine)
    engine.render()
    expect(framing.pending).toBe(true)
    Object.assign(host, { clientWidth: 40, clientHeight: 40 })
    engine.resize({ width: 40, height: 40 })
    engine.render()
    expect(framing.pending).toBe(true)
    Object.assign(host, { clientWidth: 500, clientHeight: 200 })
    engine.resize({ width: 500, height: 200 })
    engine.render()
    expect(framing.pending).toBe(false)
    expect(visible(engine)).toBe(2)
  })

  it('never overrides a camera set while it waits', () => {
    const { engine } = shown([])
    const framing = frameInitialGraph(engine, { fitToView: true })
    const restored = engine.setViewport({ center: { x: -700, y: 0 }, zoom: 2 })
    expect(framing.pending).toBe(false)
    engine.loadGraph({ nodes: far, edges: [] })
    engine.render()
    expect(engine.getViewport()).toEqual(restored)
  })

  it('stands back for a layout', async () => {
    const { engine } = shown([{ id: 'a' }, { id: 'b' }])
    const framing = frameInitialGraph(engine)
    const job = startInitialLayout(engine)!
    engine.render()
    expect(framing.pending).toBe(false)
    await job.finished
    expect(visible(engine)).toBe(2)
  })
})

describe('automatic layout of cards and groups', () => {
  type Point = { readonly x: number; readonly y: number }
  const links = [
    ['web', 'gateway'],
    ['mobile', 'gateway'],
    ['gateway', 'auth'],
    ['gateway', 'orders'],
    ['gateway', 'catalog'],
    ['gateway', 'cart'],
    ['auth', 'users'],
    ['orders', 'payments'],
    ['orders', 'inventory'],
    ['inventory', 'shipping'],
    ['shipping', 'orders'],
    ['payments', 'ledger'],
    ['payments', 'fraud'],
    ['fraud', 'events'],
    ['orders', 'events'],
    ['events', 'mail'],
    ['events', 'analytics'],
    ['events', 'audit'],
    ['catalog', 'search'],
    ['cart', 'pricing'],
    ['pricing', 'catalog'],
    ['ledger', 'audit']
  ] as const
  const size = { width: 140, height: 44 }
  const cards = (
    edges: readonly (readonly [string, string])[] = links
  ): RawGraph => ({
    nodes: [...new Set(edges.flat())].map((id) => ({
      id,
      attributes: { 'graphora:nodeSize': size }
    })),
    edges: edges.map(([source, target]) => ({
      id: `${source}-${target}`,
      source,
      target
    }))
  })
  const groups = [
    { id: 'edge', nodeIds: ['gateway', 'web', 'mobile', 'auth', 'users'] },
    {
      id: 'orders',
      nodeIds: ['orders', 'payments', 'ledger', 'inventory', 'shipping', 'cart']
    }
  ].map((group) => ({ ...group, label: group.id }))
  const boxAround = (points: readonly Point[], padding = 0) => ({
    left: Math.min(...points.map(({ x }) => x)) - size.width / 2 - padding,
    right: Math.max(...points.map(({ x }) => x)) + size.width / 2 + padding,
    top: Math.min(...points.map(({ y }) => y)) - size.height / 2 - padding,
    bottom: Math.max(...points.map(({ y }) => y)) + size.height / 2 + padding
  })
  type Box = ReturnType<typeof boxAround>
  const overlaps = (boxes: readonly Box[]) =>
    boxes.flatMap((a, index) =>
      boxes
        .slice(index + 1)
        .filter(
          (b) =>
            a.left < b.right - 0.5 &&
            b.left < a.right - 0.5 &&
            a.top < b.bottom - 0.5 &&
            b.top < a.bottom - 0.5
        )
    ).length
  const placesIn = (engine: ReturnType<typeof mounted>['engine']) =>
    new Map(
      engine.snapshot().nodes.map(({ key, position }) => [key, position!])
    )
  const boxesOf = (places: ReadonlyMap<string, Point>) =>
    [...places.values()].map((point) => boxAround([point]))
  const movements = (
    before: ReadonlyMap<string, Point>,
    after: ReadonlyMap<string, Point>
  ) =>
    [...before]
      .flatMap(([key, { x, y }]) => {
        const now = after.get(key)
        return now ? [Math.hypot(now.x - x, now.y - y)] : []
      })
      .sort((a, b) => a - b)
  const median = (values: readonly number[]) =>
    values[Math.floor(values.length / 2)]!

  it('keeps cards and the boxes of open groups apart', async () => {
    const { engine } = mounted()
    engine.loadGraph(cards())
    engine.setViewGroups({ groups })
    await startInitialLayout(engine)!.finished
    const places = placesIn(engine)
    expect(overlaps(boxesOf(places))).toBe(0)
    const inGroups = new Set(groups.flatMap(({ nodeIds }) => nodeIds))
    expect(
      overlaps([
        ...groups.map(({ nodeIds }) =>
          boxAround(
            nodeIds.map((id) => places.get(id)!),
            16
          )
        ),
        ...[...places]
          .filter(([key]) => !inGroups.has(key))
          .map(([, point]) => boxAround([point]))
      ])
    ).toBe(0)
    engine.destroy()
  })

  it('arranges open groups with measured node sizes', async () => {
    const { engine } = mounted()
    const { nodes, edges } = cards()
    engine.loadGraph({ nodes: nodes.map(({ id }) => ({ id })), edges })
    engine.setViewGroups({ groups })
    engine.updateNodeMeasurements(nodes.map(({ id }) => ({ id, ...size })))
    await startInitialLayout(engine)!.finished
    expect(overlaps(boxesOf(placesIn(engine)))).toBe(0)
    engine.destroy()
  })

  it.each([
    ['without groups', undefined],
    ['with open groups', { groups }]
  ])('keeps the picture when new data adds a node %s', async (_, view) => {
    const { engine } = mounted()
    engine.loadGraph(cards())
    engine.setViewGroups(view)
    await startInitialLayout(engine)!.finished
    const before = placesIn(engine)
    engine.loadGraph(cards([...links, ['orders', 'refunds']]))
    await startInitialLayout(engine)!.finished
    const after = placesIn(engine)
    expect(after.size).toBe(before.size + 1)
    expect(median(movements(before, after))).toBeLessThan(40)
    expect(overlaps(boxesOf(after))).toBe(0)
    engine.destroy()
  })

  it.each([
    ['without groups', undefined, false],
    [
      'with open groups',
      { groups: [{ id: 'row', nodeIds: ['0', '1'] }] },
      false
    ],
    ['with hidden nodes', undefined, true]
  ])('moves only what is near a new link %s', async (_, view, hidesNodes) => {
    const { engine } = mounted()
    const chain = Array.from(
      { length: 80 },
      (_, index) => [`${index}`, `${index + 1}`] as const
    )
    const hidden = Array.from(
      { length: 80 },
      (_, index) => ['80', `hidden${index}`] as const
    )
    const links = hidesNodes ? [...chain, ...hidden] : chain
    engine.loadGraph(cards(links))
    if (hidesNodes) {
      await startInitialLayout(engine)!.finished
      engine.setViewFilters([
        {
          id: 'hide',
          kind: 'node-filter',
          predicate: ({ key }) => !key.startsWith('hidden')
        }
      ])
      // The next layout only sees the others, but the hidden nodes have places.
      engine.loadGraph(cards(links.slice(1)))
    }
    engine.setViewGroups(view)
    await startInitialLayout(engine)!.finished
    const before = placesIn(engine)
    engine.loadGraph(cards([...links, ['1', '4']]))
    await startInitialLayout(engine)!.finished
    const after = placesIn(engine)
    expect(after.get('4')).not.toEqual(before.get('4'))
    expect(after.get('60')).toEqual(before.get('60'))
    engine.destroy()
  })

  it('leaves far nodes in place when a filter shows another node', async () => {
    const { engine } = mounted()
    const chain = Array.from(
      { length: 40 },
      (_, index) => [`${index}`, `${index + 1}`] as const
    )
    engine.loadGraph(cards([...chain, ['0', 'late']]))
    const view: GraphPresentation = {
      viewFilters: [
        {
          id: 'hide',
          kind: 'node-filter',
          predicate: ({ key }) => key !== 'late'
        }
      ]
    }
    engine.setViewFilters(view.viewFilters)
    await startInitialLayout(engine)!.finished
    const before = placesIn(engine)
    const { needsLayout } = updateGraphPresentation(engine, view, {})
    expect(needsLayout).toBe(true)
    await startInitialLayout(engine, { rearrange: true })!.finished
    const after = placesIn(engine)
    expect(after.get('late')).toBeTruthy()
    expect(after.get('30')).toEqual(before.get('30'))
    engine.destroy()
  })

  it('leaves every node in place when only its data changed', async () => {
    const { engine } = mounted()
    engine.loadGraph(cards())
    await startInitialLayout(engine)!.finished
    engine.store.updateNodePosition('users', { x: 900, y: 900 })
    const before = placesIn(engine)
    const { nodes, edges } = cards()
    engine.loadGraph({
      nodes: nodes.map((node) => ({ ...node, label: `New ${node.id}` })),
      edges
    })
    await startInitialLayout(engine)!.finished
    expect(placesIn(engine)).toEqual(before)
    engine.destroy()
  })

  it('does not take over positions from another layout', async () => {
    const { engine } = mounted()
    engine.loadGraph(cards())
    await startInitialLayout(engine)!.finished
    const first = placesIn(engine)
    await engine.startLayout({
      name: 'row',
      run: ({ nodes }) => ({
        positions: nodes.map(({ id, key }, index) => ({
          id,
          key,
          position: { x: index * 200, y: 0 }
        })),
        bounds: null
      })
    }).finished
    engine.loadGraph(cards([...links]))
    await startInitialLayout(engine)!.finished
    expect(placesIn(engine)).toEqual(first)
    engine.destroy()
  })

  describe('when a group opens', () => {
    const teams = Array.from({ length: 9 }, (_, team) => ({
      id: `team${team}`,
      label: `Team ${team}`,
      nodeIds: Array.from({ length: 6 }, (_, member) => `${team}-${member}`)
    }))
    const teamLinks = teams.flatMap(({ nodeIds }, team) => [
      ...nodeIds.slice(1).map((id) => [nodeIds[0]!, id] as const),
      [nodeIds[1]!, `${(team + 1) % 9}-2`] as const,
      [nodeIds[3]!, `${(team * 2 + 3) % 9}-4`] as const
    ])
    type Groups = NonNullable<GraphPresentation['viewGroups']>
    const viewWith = (
      groups: Groups['groups'],
      open: readonly string[]
    ): GraphPresentation => ({
      viewGroups: {
        groups,
        collapsedGroupIds: groups
          .map(({ id }) => id)
          .filter((id) => !open.includes(String(id)))
      }
    })
    const shown = (engine: ReturnType<typeof mounted>['engine']) => {
      const { nodes } = engine.viewSnapshot()
      return new Map(nodes.map(({ key, position }) => [key, position!]))
    }
    const closedKey = (
      engine: ReturnType<typeof mounted>['engine'],
      id: string
    ) => engine.viewSnapshot().nodes.find((node) => node.key.includes(id))!.key
    const start = async (groups: Groups['groups']) => {
      const { engine } = mounted()
      engine.loadGraph(cards(teamLinks))
      let view = viewWith(groups, [])
      engine.setViewGroups(view.viewGroups)
      await startInitialLayout(engine)!.finished
      const open = async (...ids: string[]) => {
        const next = viewWith(groups, ids)
        const { needsLayout } = updateGraphPresentation(engine, view, next)
        view = next
        if (needsLayout)
          await startInitialLayout(engine, { rearrange: true })!.finished
        return needsLayout
      }
      return { engine, open }
    }

    it('keeps the order of all others', async () => {
      const { engine, open } = await start(teams)
      const before = shown(engine)
      expect(await open('team4')).toBe(true)
      const after = shown(engine)
      const both = [...before].flatMap(([key, was]) => {
        const now = after.get(key)
        return now ? [{ was, now }] : []
      })
      expect(both).toHaveLength(8)
      let pairs = 0
      let swapped = 0
      for (const [index, a] of both.entries())
        for (const b of both.slice(index + 1))
          for (const axis of ['x', 'y'] as const) {
            const gap = a.was[axis] - b.was[axis]
            if (Math.abs(gap) < 30) continue
            pairs++
            if (gap * (a.now[axis] - b.now[axis]) < 0) swapped++
          }
      expect(swapped / pairs).toBeLessThan(0.15)

      engine.destroy()
    })

    it.each(teams)('puts nothing into the box of $label', async (team) => {
      const { engine, open } = await start(teams)
      await open(team.id)
      const after = shown(engine)
      const members = team.nodeIds.map((id) => after.get(id)!)
      expect(overlaps(members.map((point) => boxAround([point])))).toBe(0)
      // Cards of others can still reach up to 7 pixels into the drawn margin.
      const box = boxAround(members, 9)
      for (const [key, point] of after)
        if (!team.nodeIds.includes(key))
          expect(overlaps([box, boxAround([point])])).toBe(0)
      engine.destroy()
    })

    it('opens where the closed group was', async () => {
      const { engine, open } = await start(teams)
      const before = shown(engine)
      const place = before.get(closedKey(engine, 'team4'))!
      await open('team4')
      const after = shown(engine)
      const { left, right, top, bottom } = boxAround(
        teams[4]!.nodeIds.map((id) => after.get(id)!)
      )
      expect(place.x).toBeGreaterThan(left - 1)
      expect(place.x).toBeLessThan(right + 1)
      expect(place.y).toBeGreaterThan(top - 1)
      expect(place.y).toBeLessThan(bottom + 1)
      engine.destroy()
    })

    it('gives the page a turn while many groups open', async () => {
      const { engine } = mounted()
      const many = Array.from({ length: 80 }, (_, team) => ({
        id: `team${team}`,
        label: `Team ${team}`,
        nodeIds: Array.from({ length: 12 }, (_, member) => `${team}-${member}`)
      }))
      engine.loadGraph(
        cards(
          many.flatMap(({ nodeIds }, team) => [
            ...nodeIds.slice(1).map((id) => [nodeIds[0]!, id] as const),
            [nodeIds[1]!, `${(team + 1) % 80}-2`] as const
          ])
        )
      )
      const closed = viewWith(many, [])
      engine.setViewGroups(closed.viewGroups)
      await startInitialLayout(engine)!.finished
      updateGraphPresentation(
        engine,
        closed,
        viewWith(
          many,
          // One stays closed, so there is a picture to fit them into.
          many.slice(1).map(({ id }) => id)
        )
      )
      let turns = 0
      const timer = setInterval(() => turns++, 0)
      await startInitialLayout(engine, { rearrange: true })!.finished
      clearInterval(timer)
      expect(turns).toBeGreaterThan(3)
      engine.destroy()
    })

    it('opens a group inside another one', async () => {
      const nested = [
        ...teams.map((team, index) =>
          index < 3 ? { ...team, parentId: 'area' } : team
        ),
        { id: 'area', label: 'Area', nodeIds: [] }
      ]
      const { engine, open } = await start(nested)
      await open('area')
      await open('area', 'team1')
      const after = shown(engine)
      expect([...after.values()].every(Boolean)).toBe(true)
      expect(after.size).toBe(6 + 2 + 6)
      const inner = boxAround(
        teams[1]!.nodeIds.map((id) => after.get(id)!),
        16
      )
      // A closed group is drawn smaller than the cards.
      const closed = [...after].filter(([key]) => !key.startsWith('1-'))
      for (const [, { x, y }] of closed)
        expect(
          overlaps([
            inner,
            { left: x - 20, right: x + 20, top: y - 20, bottom: y + 20 }
          ])
        ).toBe(0)
      engine.destroy()
    })
  })
})
