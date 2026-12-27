import { describe, expect, it, vi } from 'vitest'
import {
  createEditHistory,
  type EditTransaction
} from '@graphspotlight/editing'
import {
  createGraphEngine,
  groupViewNodeId,
  type GraphGroupBoxPadding,
  type GraphViewGroup
} from '@graphspotlight/engine'
import {
  createGraphInputController,
  type GraphGroupDragArea,
  type GraphInputControllerOptions,
  type GraphInputHost,
  type GraphInputPolicy
} from '@graphspotlight/interactions'
import {
  createViewport,
  type GraphGroupDragOptions
} from '@graphspotlight/renderer'

const places = {
  a: { x: 0, y: 0 },
  b: { x: 100, y: 0 },
  c: { x: 100, y: 60 },
  d: { x: 160, y: 60 },
  out: { x: -120, y: 0 }
}
const nested: GraphViewGroup[] = [
  { id: 'outer', nodeIds: ['a', 'b'] },
  { id: 'inner', parentId: 'outer', nodeIds: ['c', 'd'] }
]

/** The middle of the surface is the origin of the graph, at zoom 1. */
const at = (x: number, y: number) => ({ x: x + 400, y: y + 300 })

function setup(
  policy: GraphInputPolicy = {},
  {
    groups = nested,
    collapsedGroupIds = [] as string[],
    ...options
  }: Partial<GraphInputControllerOptions> & {
    groups?: GraphViewGroup[]
    collapsedGroupIds?: string[]
  } = {}
) {
  const engine = createGraphEngine({
    graph: {
      nodes: Object.entries(places).map(([id, position]) => ({ id, position })),
      edges: []
    },
    viewport: createViewport({ width: 800, height: 600, zoom: 1 })
  })
  engine.setViewGroups({ groups, collapsedGroupIds })
  const renderer = {
    pick(point: { x: number; y: number }) {
      const snapshot = engine.viewSnapshot()
      const index = snapshot.nodes.findIndex(({ position }) => {
        const { x, y } = at(position!.x, position!.y)
        return Math.hypot(point.x - x, point.y - y) < 16
      })
      const node = snapshot.nodes[index]
      return node === undefined
        ? ({ type: 'canvas', screenPoint: point, worldPoint: point } as never)
        : ({
            type: 'node',
            nodeId: node.id,
            node,
            provenance: snapshot.provenance.nodes[index]
          } as never)
    }
  }
  const controller = createGraphInputController(
    { ...hostOf(engine), pick: renderer.pick } as never,
    renderer,
    { policy: { dragGroups: true, ...policy }, ...options }
  )
  const drag = (
    from: { x: number; y: number },
    by: { x: number; y: number },
    release = true
  ) => {
    controller.pointerDown({ pointerId: 1, point: from })
    controller.pointerMove({
      pointerId: 1,
      point: { x: from.x + by.x / 2, y: from.y + by.y / 2 }
    })
    const to = { pointerId: 1, point: { x: from.x + by.x, y: from.y + by.y } }
    controller.pointerMove(to)
    if (release) controller.pointerUp(to)
  }
  const position = (id: string) => engine.store.getNode(id)!.position
  const moved = () =>
    Object.fromEntries(
      Object.entries(places).flatMap(([id, before]) => {
        const { x, y } = position(id)!
        return x === before.x && y === before.y
          ? []
          : [[id, [x - before.x, y - before.y]]]
      })
    )
  return { engine, controller, drag, position, moved }
}

/** The engine as an input host whose picking the test decides. */
function hostOf(engine: ReturnType<typeof createGraphEngine>): object {
  return new Proxy(engine, {
    get(target, key) {
      const value = Reflect.get(target, key, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
    ownKeys: () => [
      'getViewport',
      'setViewport',
      'getInteractionState',
      'setInteractionState',
      'canDragNode',
      'nodesMoved',
      'startNodeDragGroup',
      'startGroupDrag',
      'pickGroup',
      'updateNodePosition',
      'store'
    ],
    getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true })
  })
}

const insideOuter = at(50, 0)
const insideInner = at(130, 60)

describe('dragging a group by its box', () => {
  it('moves the nodes of the box and of the groups inside it', () => {
    const { drag, moved, engine } = setup()
    const camera = engine.getViewport()
    drag(insideOuter, { x: 30, y: 20 })
    expect(moved()).toEqual({
      a: [30, 20],
      b: [30, 20],
      c: [30, 20],
      d: [30, 20]
    })
    expect(engine.getViewport()).toEqual(camera)
    expect(engine.getInteractionState().draggingNodeId).toBeNull()
  })

  it('moves only the innermost group under the pointer', () => {
    const { drag, moved } = setup()
    drag(insideInner, { x: 0, y: 40 })
    expect(moved()).toEqual({ c: [0, 40], d: [0, 40] })
  })

  it('takes the zoom into account and uses the paddings of the boxes', () => {
    const narrow = setup()
    // 45 units above the nodes, which is outside of the default padding.
    drag(narrow, at(50, -45))
    expect(narrow.moved()).toEqual({})
    const wide = setup({ dragGroups: { padding: 28, nestedPadding: 24 } })
    drag(wide, at(50, -45))
    expect(Object.keys(wide.moved())).toEqual(['a', 'b', 'c', 'd'])
    const zoomed = setup()
    zoomed.engine.setViewport({ zoom: 2 })
    drag(zoomed, at(90, 40))
    expect(zoomed.moved().a).toEqual([5, 5])

    function drag(
      host: ReturnType<typeof setup>,
      from: { x: number; y: number }
    ) {
      host.drag(from, { x: 10, y: 10 })
    }
  })

  it('moves the camera everywhere else, and in the box when it is off', () => {
    for (const [policy, from] of [
      [{}, at(-300, 0)],
      [{ dragGroups: false }, insideOuter],
      [{ drag: false }, insideOuter]
    ] as const) {
      const { drag, moved, engine } = setup(policy)
      const { center } = engine.getViewport()
      drag(from, { x: 30, y: 0 })
      expect(moved()).toEqual({})
      expect(engine.getViewport().center.x).toBe(center.x - 30)
    }
  })

  it('still drags one node, and still clicks', () => {
    const onClick = vi.fn()
    const { drag, moved, controller } = setup({}, { onClick })
    drag(at(0, 0), { x: 0, y: 30 })
    expect(moved()).toEqual({ a: [0, 30] })
    controller.pointerDown({ pointerId: 1, point: insideInner })
    controller.pointerUp({ pointerId: 1, point: insideInner })
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(moved()).toEqual({ a: [0, 30] })
  })

  it('reports the group and its nodes', () => {
    const onDragStart = vi.fn()
    const onDragEnd = vi.fn()
    const { drag } = setup({}, { onDragStart, onDragEnd })
    drag(insideInner, { x: 12, y: 0 })
    expect(onDragStart).toHaveBeenCalledTimes(1)
    const { nodeId, position, group } = onDragEnd.mock.calls[0]![0]
    expect(nodeId).toBe('c')
    expect(position).toEqual({ x: 112, y: 60 })
    expect(group.groupId).toBe('inner')
    expect(group.members.map(({ id }: { id: string }) => id)).toEqual([
      'c',
      'd'
    ])
  })

  it('goes back when the drag is cancelled', () => {
    const { drag, moved, controller } = setup({ dragCancelBehavior: 'restore' })
    drag(insideOuter, { x: 30, y: 20 }, false)
    expect(Object.keys(moved())).toHaveLength(4)
    controller.cancelGesture('escape')
    expect(moved()).toEqual({})
  })

  it('pins the nodes when dragging pins', () => {
    const { drag, engine } = setup()
    engine.setPinOnDrag(true)
    drag(insideInner, { x: 12, y: 0 })
    expect(engine.getPinnedNodeIds()).toEqual(['c', 'd'])
  })

  it('moves the camera when the view has more nodes than allowed', () => {
    const onDragGroupReject = vi.fn()
    const { drag, moved } = setup(
      { maxDragViewNodes: 2 },
      { onDragGroupReject }
    )
    drag(insideOuter, { x: 30, y: 0 })
    expect(onDragGroupReject).toHaveBeenCalledWith('view-budget')
    expect(moved()).toEqual({})
  })
})

describe('dragging groups with closed groups', () => {
  const placeOf = (engine: ReturnType<typeof createGraphEngine>, id: string) =>
    engine.viewSnapshot().nodes.find(({ key }) => key === groupViewNodeId(id))!
      .position!

  it('moves a closed group by its node, with everything inside', () => {
    const { drag, moved, engine } = setup({}, { collapsedGroupIds: ['outer'] })
    const { x, y } = placeOf(engine, 'outer')
    drag(at(x, y), { x: 50, y: -10 })
    expect(moved()).toEqual({
      a: [50, -10],
      b: [50, -10],
      c: [50, -10],
      d: [50, -10]
    })
    expect(placeOf(engine, 'outer')).toEqual({ x: x + 50, y: y - 10 })
  })

  it('takes a closed group inside along, also when it opens later', () => {
    const { drag, moved, engine } = setup({}, { collapsedGroupIds: ['inner'] })
    const { x, y } = placeOf(engine, 'inner')
    drag(insideOuter, { x: 30, y: 20 })
    expect(placeOf(engine, 'inner')).toEqual({ x: x + 30, y: y + 20 })
    engine.setViewGroups({ groups: nested })
    expect(moved().d).toEqual([30, 20])
  })

  it('closes a group where its box is now', () => {
    const { drag, engine } = setup({}, { collapsedGroupIds: ['inner'] })
    const { x, y } = placeOf(engine, 'inner')
    engine.setViewGroups({ groups: nested })
    drag(insideInner, { x: 0, y: 200 })
    engine.setViewGroups({ groups: nested, collapsedGroupIds: ['inner'] })
    expect(placeOf(engine, 'inner')).toEqual({ x, y: y + 200 })
  })

  it('leaves a closed group in place when only a part of it moves', () => {
    const { engine } = setup({}, { collapsedGroupIds: ['inner'] })
    const before = placeOf(engine, 'inner')
    engine.store.updateNodePosition('c', { x: 0, y: 0 })
    expect(placeOf(engine, 'inner')).toEqual(before)
    engine.setSyntheticNodePositions([
      { id: groupViewNodeId('inner'), position: { x: 7, y: 7 } }
    ])
    expect(placeOf(engine, 'inner')).toEqual({ x: 7, y: 7 })
  })

  it('undoes a drag in one step, with closed groups', () => {
    let step: EditTransaction | undefined
    const { drag, moved, engine } = setup(
      {},
      {
        collapsedGroupIds: ['inner'],
        onDragLifecycle({ phase, group }) {
          if (phase === 'started')
            step = history.begin('Move group', {
              nodeIds: group!.members.map(({ id }) => id)
            })
          else step?.end()
        }
      }
    )
    const history = createEditHistory(engine.store)
    const before = placeOf(engine, 'inner')
    drag(insideOuter, { x: 30, y: 20 })
    expect(history.getState().undoCount).toBe(1)
    expect(history.undo().ok).toBe(true)
    expect(moved()).toEqual({})
    expect(placeOf(engine, 'inner')).toEqual(before)
    expect(history.redo().ok).toBe(true)
    expect(Object.keys(moved())).toHaveLength(4)
  })
})

describe('groups in an input of your own', () => {
  it('finds a group by its box and moves it', () => {
    const { engine, moved } = setup()
    const boxes: GraphGroupBoxPadding = { padding: 28, nestedPadding: 24 }
    expect(engine.pickGroup(at(130, 60), boxes)).toBe('inner')
    expect(engine.pickGroup(at(50, -45), boxes)).toBe('outer')
    expect(engine.pickGroup(at(50, -45))).toBeNull()

    const options: GraphGroupDragOptions = {
      groupId: 'inner',
      maxDragViewNodes: 5
    }
    const start = engine.startGroupDrag(options)
    if (!start.ok) throw new Error(start.reason)
    start.session.move({ x: 5, y: 6 })
    start.session.end()
    expect(moved()).toEqual({ c: [5, 6], d: [5, 6] })
    expect(engine.startGroupDrag({ groupId: 'unknown' }).ok).toBe(false)
  })

  it('passes the paddings to the host that picks the group', () => {
    const { engine } = setup()
    const area: GraphGroupDragArea = { padding: 40, nestedPadding: 4 }
    const pickGroup = vi.fn<NonNullable<GraphInputHost['pickGroup']>>(
      (point, padding) => engine.pickGroup(point, padding)
    )
    const startGroupDrag = vi.fn<NonNullable<GraphInputHost['startGroupDrag']>>(
      (options) => engine.startGroupDrag(options)
    )
    const host: GraphInputHost = {
      store: engine.store,
      getViewport: () => engine.getViewport(),
      setViewport: (viewport) => engine.setViewport(viewport),
      getInteractionState: () => engine.getInteractionState(),
      setInteractionState: (state) => engine.setInteractionState(state),
      pickGroup,
      startGroupDrag
    }
    const policy: GraphInputPolicy = { dragGroups: area }
    const controller = createGraphInputController(
      host,
      { pick: () => null },
      { policy }
    )
    controller.pointerDown({ pointerId: 1, point: insideInner })
    controller.pointerMove({ pointerId: 1, point: at(150, 60) })
    controller.pointerUp({ pointerId: 1, point: at(150, 60) })
    expect(pickGroup.mock.calls[0]).toEqual([insideInner, area])
    expect(startGroupDrag.mock.calls[0]![0].groupId).toBe('inner')
  })
})
