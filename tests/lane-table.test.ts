// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import {
  attachLaneEditing,
  createEditCommands,
  createEditHistory,
  type LaneChange,
  type LaneChangeType,
  type LaneEditingOptions
} from '@graphspotlight/editing'
import {
  createGraphEngine,
  createLaneTableLayer,
  type GraphEngine
} from '@graphspotlight/engine'
import {
  createLaneTable,
  createLaneTableLayout,
  isSameLayoutConfiguration,
  type LaneAxis,
  type LaneTableLayoutOptions,
  type LaneTableState
} from '@graphspotlight/layouts'
import {
  CanvasGraphRenderer,
  createViewport,
  worldToScreen
} from '@graphspotlight/renderer'

interface Task {
  team?: string | null
  phase?: number
  note?: string
}
const graph = {
  nodes: [
    { id: 'Plan', data: { team: 'shop', phase: 1 } },
    { id: 'Build', data: { team: 'works', phase: 1 } },
    { id: 'Test', data: { team: 'works', phase: 2 } },
    { id: 'Ship', data: { team: 'shop', phase: 2 } }
  ] as { id: string; data: Task }[],
  edges: [
    { id: '1', source: 'Plan', target: 'Build' },
    { id: '2', source: 'Build', target: 'Test' },
    { id: '3', source: 'Test', target: 'Ship' }
  ]
}
const rows = [
  { id: 'shop', title: 'Shop' },
  { id: 'works', title: 'Works' }
]
const columns = [
  { id: 1, title: 'First' },
  { id: 2, title: 'Second' }
]

const cleanups: (() => void)[] = []

/** A graph of 900 by 600 pixels with the table at its top left corner. */
async function open(
  given: {
    state?: LaneTableState
    layout?: Partial<LaneTableLayoutOptions<Task>>
    editing?: Partial<LaneEditingOptions<Task>>
    nodes?: typeof graph.nodes
  } = {}
) {
  for (const cleanup of cleanups.splice(0)) cleanup()
  // happy-dom has no Canvas. A browser draws for real.
  const probe = document.createElement('canvas').getContext('2d')
  const stub = probe
    ? undefined
    : vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
        () =>
          new Proxy(
            {},
            {
              get: (_, name) =>
                name === 'measureText'
                  ? (text: string) => ({ width: text.length * 50 })
                  : () => undefined,
              set: () => true
            }
          ) as never
      )
  const container = document.createElement('div')
  container.style.cssText = 'position:relative;width:900px;height:600px'
  document.body.append(container)
  const table = createLaneTable(given.state ?? { rows, columns })
  const layout = createLaneTableLayout<Task>({
    table,
    row: 'team',
    column: 'phase',
    ...given.layout
  })
  const renderer = new CanvasGraphRenderer<Task>()
  const engine: GraphEngine<Task> = createGraphEngine<Task>({
    renderer,
    layout,
    graph: {
      nodes: given.nodes ?? graph.nodes,
      edges: given.nodes ? [] : graph.edges
    },
    viewport: createViewport({
      width: 900,
      height: 600,
      center: { x: 450, y: 300 },
      zoom: 1
    })
  })
  engine.mount(container)
  renderer.addLayer(createLaneTableLayer({ layout }))
  await engine.runLayout()
  const history = createEditHistory(engine.store)
  const changes: LaneChange[] = []
  const editing = attachLaneEditing<Task>({
    engine,
    renderer: { addLayer: (layer) => renderer.addLayer(layer) },
    layout,
    history,
    runLayout: () => engine.runLayout(),
    onCommit: (change) => changes.push(change),
    ...given.editing
  })
  engine.render()
  cleanups.push(() => {
    editing.dispose()
    engine.destroy()
    container.remove()
    stub?.mockRestore()
  })
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
    engine.render()
  }
  const header = (name: string) => {
    const found = [
      ...container.querySelectorAll<HTMLElement>('[aria-label][tabindex="0"]')
    ].find((element) => element.getAttribute('aria-label')!.startsWith(name))
    if (!found) throw new Error(`No header ${name}.`)
    return found
  }
  const names = () =>
    [
      ...container.querySelectorAll('[role="application"] > [role="button"]')
    ].map((element) => element.getAttribute('aria-label'))
  /** `x` and `y` count from the corner of the graph, wherever the page has it. */
  const press = (element: HTMLElement, type: string, x: number, y: number) => {
    const { left, top } = container.getBoundingClientRect()
    element.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        button: 0,
        pointerId: 1,
        clientX: left + x,
        clientY: top + y
      })
    )
  }
  const drag = async (
    element: HTMLElement,
    from: readonly [number, number],
    to: readonly [number, number]
  ) => {
    press(element, 'pointerdown', ...from)
    press(element, 'pointermove', ...to)
    press(element, 'pointermove', ...to)
    press(element, 'pointerup', ...to)
    await settle()
  }
  const key = async (
    element: HTMLElement,
    name: string,
    init: KeyboardEventInit = {}
  ) => {
    const event = { key: name, bubbles: true, cancelable: true, ...init }
    element.dispatchEvent(new KeyboardEvent('keydown', event))
    element.dispatchEvent(new KeyboardEvent('keyup', event))
    await settle()
  }
  /** Moves a node as the end of a drag does. */
  const drop = async (moves: Record<string, { x: number; y: number }>) => {
    const from = Object.keys(moves).map((id) => ({
      id,
      position: engine.store.getNode(id)!.position
    }))
    for (const [id, position] of Object.entries(moves))
      engine.updateNodePosition(id, position)
    engine.reportMove(from)
    await settle()
  }
  const lane = (axis: 'rows' | 'columns', id: string | number) =>
    layout.getGeometry()![axis].find((item) => item.id === id)!
  const middle = (row: string, column: number) => ({
    x: lane('columns', column).x + lane('columns', column).width / 2,
    y: lane('rows', row).y + lane('rows', row).height / 2
  })
  const team = (id: string) => engine.store.getNode(id)!.data
  return {
    container,
    engine,
    table,
    layout,
    renderer,
    history,
    changes,
    editing,
    settle,
    header,
    names,
    drag,
    key,
    drop,
    lane,
    middle,
    team,
    press
  }
}

const at = (engine: GraphEngine<Task>, id: string) =>
  engine.store.getNode(id)!.position!

describe('a layout for a table of lanes', () => {
  it('puts each node into the cell of its row and column', async () => {
    const { engine, layout, table } = await open()
    const geometry = layout.getGeometry()!
    expect(geometry).toMatchObject({ x: 0, y: 0 })
    expect(geometry.width).toBe(
      geometry.rows[0]!.header.width +
        geometry.columns.reduce((sum, { width }) => sum + width, 0)
    )
    expect(geometry.height).toBe(
      geometry.columns[0]!.header.height +
        geometry.rows.reduce((sum, { height }) => sum + height, 0)
    )
    const { header } = geometry.columns[1]!
    expect([header.x, header.y]).toEqual([
      geometry.columns[0]!.x + geometry.columns[0]!.width,
      0
    ])
    const axes: LaneAxis[] = [geometry.rows[0]!.axis, geometry.columns[0]!.axis]
    expect(axes).toEqual(['row', 'column'])
    expect([layout.table, layout.row, layout.column]).toEqual([
      table,
      'team',
      'phase'
    ])
    for (const { id, data } of graph.nodes) {
      const { x, y } = at(engine, id)
      const row = geometry.rows.find((lane) => lane.id === data.team)!
      const column = geometry.columns.find((lane) => lane.id === data.phase)!
      expect(y).toBeGreaterThan(row.y)
      expect(y).toBeLessThan(row.y + row.height)
      expect(x).toBeGreaterThan(column.x)
      expect(x).toBeLessThan(column.x + column.width)
    }
    expect(geometry.rows.map(({ title }) => title)).toEqual(['Shop', 'Works'])
    expect(layout.getRegions()).toHaveLength(4)
  })

  it('lets edges run from left to right inside a column', async () => {
    const { engine } = await open()
    expect(at(engine, 'Plan').x).toBeLessThan(at(engine, 'Build').x)
    expect(at(engine, 'Test').x).toBeLessThan(at(engine, 'Ship').x)
  })

  it('works with rows only, columns only and from top to bottom', async () => {
    const onlyRows = await open({
      state: { rows },
      layout: { column: undefined }
    })
    expect(onlyRows.layout.getGeometry()!.columns).toEqual([])
    expect(at(onlyRows.engine, 'Plan').x).toBeLessThan(
      at(onlyRows.engine, 'Test').x
    )
    const onlyColumns = await open({
      state: { columns },
      layout: { row: undefined }
    })
    expect(onlyColumns.layout.getGeometry()!.rows).toEqual([])
    expect(at(onlyColumns.engine, 'Plan').y).toBeLessThan(
      at(onlyColumns.engine, 'Build').y
    )
    const down = await open({ layout: { direction: 'TB' } })
    expect(at(down.engine, 'Build').y).toBeGreaterThan(
      at(down.engine, 'Plan').y
    )
    expect(at(down.engine, 'Ship').x).toBeGreaterThan(at(down.engine, 'Plan').x)
  })

  it('keeps chosen sizes, but never cuts off nodes', async () => {
    const { lane, table, settle } = await open({
      state: {
        rows: [
          { id: 'shop', size: 200 },
          { id: 'works', size: 1 }
        ],
        columns
      }
    })
    expect(lane('rows', 'shop').height).toBe(200)
    expect(lane('rows', 'works').height).toBe(lane('rows', 'works').minSize)
    expect(lane('rows', 'works').minSize).toBeGreaterThan(40)
    table.setState({ rows, columns: [{ id: 1, size: 500 }, { id: 2 }] })
    await settle()
    expect(lane('columns', 1).width).toBe(500)
  })

  it('shows lanes without nodes and lanes that only the data has', async () => {
    const { layout } = await open({
      state: { rows: [{ id: 'empty' }, { id: 'shop' }], columns },
      nodes: [
        { id: 'a', data: { team: null, phase: 1 } },
        { id: 'b', data: { team: 'new', phase: 1 } },
        { id: 'c', data: { team: 'shop', phase: 1 } }
      ]
    })
    expect(
      layout.getGeometry()!.rows.map(({ id, isDeclared }) => [id, isDeclared])
    ).toEqual([
      ['empty', true],
      ['shop', true],
      ['new', false],
      ['', false]
    ])
  })

  it('shows the lanes of a graph without nodes', async () => {
    const { layout, names } = await open({ nodes: [] })
    expect(layout.getGeometry()!.rows).toHaveLength(2)
    expect(names()).toEqual([
      'Shop, row 1 of 2',
      'Works, row 2 of 2',
      'First, column 1 of 2',
      'Second, column 2 of 2'
    ])
  })

  it('orders nodes in a cell by a number', async () => {
    const { engine } = await open({
      layout: { step: ({ id }) => (id === 'Plan' ? 2 : 1) }
    })
    expect(at(engine, 'Plan').x).toBeGreaterThan(at(engine, 'Build').x)
  })

  it('keeps its corner in place and takes all distances', async () => {
    const { layout } = await open({
      layout: {
        origin: { x: 30, y: -20 },
        nodeGap: 5,
        stepGap: 10,
        lanePadding: 4,
        rowHeaderSize: 90,
        columnHeaderSize: 24
      }
    })
    const { x, y, rows, columns } = layout.getGeometry()!
    expect([x, y]).toEqual([30, -20])
    expect(rows[0]!.header.width).toBe(90)
    expect(columns[0]!.header.height).toBe(24)
    expect(rows[0]!.y).toBe(4)
  })

  it('tells listeners about new lanes', () => {
    const table = createLaneTable({ rows })
    const seen: number[] = []
    const stop = table.subscribe((state) => seen.push(state.rows.length))
    table.setState({ rows: [] })
    table.setState(table.getState())
    stop()
    table.setState({ rows })
    expect(seen).toEqual([0])
  })

  it('refuses options that make no table', () => {
    const table = createLaneTable()
    expect(() => createLaneTableLayout({ table })).toThrow('row, column')
    expect(() =>
      createLaneTableLayout({ table: {} as never, row: 'a' })
    ).toThrow('createLaneTable')
    expect(() => createLaneTable({ rows: [{ id: 1 }, { id: '1' }] })).toThrow(
      'twice'
    )
    expect(() => createLaneTable({ rows: [{ id: 1, size: -1 }] })).toThrow(
      'at least 0'
    )
    const layout = createLaneTableLayout({ table, row: 'a' })
    expect(
      isSameLayoutConfiguration(
        layout,
        createLaneTableLayout({ table, row: 'a' })
      )
    ).toBe(false)
  })
})

describe('the layer of a lane table', () => {
  it('exports lanes with their titles', async () => {
    const { renderer, layout, engine } = await open()
    renderer.addLayer(
      createLaneTableLayer({
        id: 'second',
        layout,
        fill: ({ id }) => (id === 'shop' ? '#ff0000' : '#00ff00'),
        headerFill: '#0000ff',
        stroke: '#123456',
        color: '#654321',
        fontSize: 11
      })
    )
    engine.render()
    const { svg } = renderer.exportSvg({ scope: 'graph' })
    for (const part of ['Works', 'Second', '#ff0000', '#0000ff', '#654321'])
      expect(svg).toContain(part)
  })
})

describe('editing the lanes of a table', () => {
  it('moves a row with the pointer as one undo step', async () => {
    const { header, drag, names, history, settle, engine, lane } = await open()
    const { y, height } = lane('rows', 'works')
    const before = at(engine, 'Plan').y
    await drag(header('Shop'), [20, 60], [20, y + height - 4])
    expect(names().slice(0, 2)).toEqual([
      'Works, row 1 of 2',
      'Shop, row 2 of 2'
    ])
    expect(at(engine, 'Plan').y).toBeGreaterThan(before)
    expect(history.getState().undoCount).toBe(1)
    history.undo()
    await settle()
    expect(names()[0]).toBe('Shop, row 1 of 2')
    expect(at(engine, 'Plan').y).toBe(before)
    history.redo()
    await settle()
    expect(names()[0]).toBe('Works, row 1 of 2')
  })

  it('leaves everything as it was when a drag is cancelled', async () => {
    const { header, press, key, names, history, table, editing } = await open()
    const before = table.getState()
    press(header('Shop'), 'pointerdown', 20, 60)
    expect(editing.getState().isDragging).toBe(false)
    press(header('Shop'), 'pointermove', 20, 400)
    expect(editing.getState().isDragging).toBe(true)
    await key(header('Shop'), 'Escape')
    press(header('Shop'), 'pointerup', 20, 400)
    expect(names()[0]).toBe('Shop, row 1 of 2')
    expect(table.getState()).toEqual(before)
    expect(history.getState().canUndo).toBe(false)
  })

  it('resizes a column at its border, down to its nodes', async () => {
    const { header, drag, lane, table } = await open()
    const edge = () =>
      header('First').querySelector<HTMLElement>('[data-lane-edge]')!
    const { width, minSize } = lane('columns', 1)
    await drag(edge(), [300, 10], [360, 10])
    expect(lane('columns', 1).width).toBe(width + 60)
    await drag(edge(), [360, 10], [0, 10])
    expect(lane('columns', 1).width).toBe(minSize)
    edge().dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(table.getState().columns[0]).toEqual({ id: 1, title: 'First' })
  })

  it('moves, resizes, renames, adds and removes with keys', async () => {
    const { header, key, names, lane, table, history, container } = await open()
    await key(header('First'), 'ArrowRight')
    expect(names().slice(2)).toEqual([
      'Second, column 1 of 2',
      'First, column 2 of 2'
    ])
    const { height } = lane('rows', 'shop')
    await key(header('Shop'), 'ArrowDown', { shiftKey: true })
    expect(lane('rows', 'shop').height).toBe(height + 10)
    expect(history.getState().undoLabel).toBe('Change lane size')

    await key(header('Shop'), 'F2')
    const input = container.querySelector('input')!
    expect(input.value).toBe('Shop')
    input.value = 'Store'
    await key(input, 'Enter')
    expect(table.getState().rows[0]!.title).toBe('Store')

    await key(header('Store'), '+')
    expect(table.getState().rows.map(({ id }) => id)).toEqual([
      'shop',
      'row-1',
      'works'
    ])
    expect(container.querySelector('input')!.value).toBe('New row')
    await key(container.querySelector('input')!, 'Escape')
    await key(header('New row'), 'Delete')
    expect(names()).toHaveLength(4)
    expect(history.getState().undoCount).toBe(5)
  })

  it('makes one step of a held key', async () => {
    const { header, history, table, settle } = await open()
    const element = header('Shop')
    for (let index = 0; index < 4; index++) {
      element.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true })
      )
      await settle()
    }
    element.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowDown' }))
    expect(history.getState().undoCount).toBe(1)
    history.undo()
    expect(table.getState().rows[0]).toEqual({ id: 'shop', title: 'Shop' })
  })

  it('moves the nodes of a removed lane next door, and back', async () => {
    const { editing, team, history, changes, settle, names } = await open()
    expect(editing.remove({ axis: 'row', id: 'shop' })).toBe(true)
    await settle()
    expect(team('Plan')).toEqual({ team: 'works', phase: 1 })
    expect(names()[0]).toBe('Works, row 1 of 1')
    expect(changes[0]).toMatchObject({
      type: 'remove',
      lane: { axis: 'row', id: 'shop' },
      nodes: [
        { id: 'Plan', from: { row: 'shop' }, to: { row: 'works' } },
        { id: 'Ship', from: { row: 'shop' }, to: { row: 'works' } }
      ]
    })
    expect(editing.remove({ axis: 'row', id: 'works' })).toBe(false)
    history.undo()
    await settle()
    expect(team('Plan')).toEqual({ team: 'shop', phase: 1 })
    expect(names()[0]).toBe('Shop, row 1 of 2')
    expect(changes[1]!.after).toEqual(changes[0]!.before)
    expect(changes[1]!.nodes[0]).toEqual({
      id: 'Plan',
      from: { row: 'works', column: 1 },
      to: { row: 'shop', column: 1 }
    })
  })

  it('gives a dropped node its new lane, with one undo step', async () => {
    const { engine, history, drop, middle, team, changes, settle } =
      await open()
    createEditCommands(engine, { history })
    const before = at(engine, 'Plan')
    await drop({ Plan: middle('works', 2) })
    expect(team('Plan')).toEqual({ team: 'works', phase: 2 })
    expect(changes[0]).toMatchObject({
      type: 'assign',
      nodes: [
        {
          id: 'Plan',
          from: { row: 'shop', column: 1 },
          to: { row: 'works', column: 2 }
        }
      ]
    })
    expect(history.getState().undoCount).toBe(1)
    history.undo()
    await settle()
    expect(team('Plan')).toEqual({ team: 'shop', phase: 1 })
    expect(at(engine, 'Plan')).toEqual(before)
  })

  it('drops several nodes in different cells as one step', async () => {
    const { drop, middle, team, history } = await open()
    await drop({ Plan: middle('works', 2), Build: middle('shop', 2) })
    expect(team('Plan')).toEqual({ team: 'works', phase: 2 })
    expect(team('Build')).toEqual({ team: 'shop', phase: 2 })
    expect(history.getState().undoCount).toBe(1)
  })

  it('keeps a node where it is inside its lane, and brings it back from outside', async () => {
    const { engine, drop, history } = await open()
    createEditCommands(engine, { history })
    const start = at(engine, 'Plan')
    await drop({ Plan: { x: start.x + 6, y: start.y } })
    expect(at(engine, 'Plan').x).toBe(start.x + 6)
    expect(history.getState().undoLabel).toBe('Move')
    await drop({ Plan: { x: -500, y: -500 } })
    expect(at(engine, 'Plan')).toEqual(start)
  })

  it('asks the app before a change', async () => {
    const { header, key, editing, names, table, drop, middle, team, engine } =
      await open({ editing: { canChange: () => false } })
    const before = table.getState()
    await key(header('Shop'), 'ArrowDown')
    await key(header('Shop'), 'ArrowDown', { shiftKey: true })
    expect(editing.add('row')).toBeNull()
    const start = at(engine, 'Plan')
    await drop({ Plan: middle('works', 2) })
    expect(names()[0]).toBe('Shop, row 1 of 2')
    expect(table.getState()).toEqual(before)
    expect(team('Plan')).toEqual({ team: 'shop', phase: 1 })
    expect(at(engine, 'Plan')).toEqual(start)
  })

  it('writes data in the way of the app', async () => {
    const byFunction = { row: ({ data }: { data?: Task }) => data?.team }
    await expect(open({ layout: byFunction })).rejects.toThrow('Pass assign')
    const { editing, team } = await open({
      layout: byFunction,
      editing: {
        assign: ({ data }, { row }) => ({
          ...data,
          team: String(row),
          note: 'moved'
        })
      }
    })
    expect(editing.assign(['Plan', 'nobody'], { row: 'works' })).toBe(true)
    expect(team('Plan')).toEqual({ team: 'works', phase: 1, note: 'moved' })
    expect(editing.assign(['Plan'], { row: 'works' })).toBe(false)
  })

  it('works through methods, with own lanes and texts', async () => {
    const { editing, table, lane, settle, container, history, changes } =
      await open({
        editing: {
          createLane: (axis) => ({ id: `own-${axis}`, title: 'Eigene' }),
          labels: {
            group: 'Zeilen und Spalten',
            instructions: '',
            lane: ({ title }, position) => `${position}: ${title}`,
            change: ({ type }) => `Fertig: ${type}`,
            steps: { add: 'Neu' },
            rename: 'Umbenennen',
            add: 'Neue',
            remove: 'Weg',
            newLane: () => 'Neu'
          }
        }
      })
    const states: boolean[] = []
    const stop = editing.onChange(({ selected }) =>
      states.push(selected !== null)
    )
    const added = editing.add('row', 'shop')!
    expect(added).toEqual({ axis: 'row', id: 'own-row' })
    expect(history.getState().undoLabel).toBe('Neu')
    expect(container.querySelector('[role="status"]')!.textContent).toBe(
      'Fertig: add'
    )
    await settle()
    expect(container.querySelector('[aria-label="2: Eigene"]')).not.toBeNull()
    editing.select(added)
    expect(editing.getState().selected).toEqual(added)
    expect(states.at(-1)).toBe(true)
    editing.move(added, 0)
    editing.rename(added, 'Erste')
    editing.resize(added, 150)
    await settle()
    expect(table.getState().rows[0]).toEqual({
      id: 'own-row',
      title: 'Erste',
      size: 150
    })
    expect(lane('rows', 'own-row').height).toBe(150)
    editing.resize(added, null)
    editing.editTitle(added)
    expect(container.querySelector('input')!.getAttribute('aria-label')).toBe(
      'Umbenennen'
    )
    expect(editing.cellAt({ x: -1, y: -1 })).toBeNull()
    const types: LaneChangeType[] = changes.map(({ type }) => type)
    expect(types).toEqual(['add', 'move', 'rename', 'resize', 'resize'])
    stop()
    editing.dispose()
    expect(container.querySelector('input')).toBeNull()
  })

  it('follows the camera and lets go of the lane on a press on the graph', async () => {
    const { header, engine, container, editing, press, lane } = await open()
    editing.select({ axis: 'row', id: 'works' })
    engine.setViewport({ zoom: 2 })
    engine.render()
    const { x, y } = worldToScreen(
      engine.getViewport(),
      lane('rows', 'works').header
    )
    expect(header('Works').style.transform.replaceAll(' ', '')).toBe(
      `translate(${x}px,${y}px)`
    )
    press(container, 'pointerdown', 600, 500)
    expect(editing.getState().selected).toBeNull()
  })

  it('takes lanes that only the data has into the table once they change', async () => {
    const { editing, table } = await open({ state: { rows: [rows[0]!] } })
    editing.resize({ axis: 'row', id: 'shop' }, 200)
    expect(table.getState().rows).toHaveLength(1)
    editing.rename({ axis: 'row', id: 'works' }, 'Factory')
    expect(table.getState().rows.map(({ title }) => title)).toEqual([
      'Shop',
      'Factory'
    ])
  })

  it('takes back the title of a lane that had a size, but none', async () => {
    const { editing, table, history } = await open({
      state: { rows: [{ id: 'shop', size: 200 }] }
    })
    editing.rename({ axis: 'row', id: 'shop' }, 'Store')
    expect(history.undo().ok).toBe(true)
    expect(table.getState().rows).toEqual([{ id: 'shop', size: 200 }])
    expect(history.redo().ok).toBe(true)
    expect(table.getState().rows[0]!.title).toBe('Store')
  })

  it('makes a step of a size that keys still change before the next change', async () => {
    const { editing, table, history, header } = await open()
    const before = table.getState()
    header('Shop').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true })
    )
    editing.rename({ axis: 'row', id: 'works' }, 'Factory')
    header('Shop').dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift' }))
    expect(history.getState().undoCount).toBe(2)
    expect(history.undo().ok).toBe(true)
    expect(history.undo().ok).toBe(true)
    expect(table.getState()).toEqual(before)
  })

  it('stops when its graph is removed first', async () => {
    const { engine, editing } = await open({
      editing: { runLayout: undefined }
    })
    const errors: unknown[] = []
    const onError = (error: unknown) => errors.push(error)
    addEventListener('error', onError)
    addEventListener('unhandledrejection', onError)
    editing.add('row')
    engine.destroy()
    await new Promise((resolve) => setTimeout(resolve, 5))
    editing.dispose()
    removeEventListener('error', onError)
    removeEventListener('unhandledrejection', onError)
    expect(errors).toEqual([])
    expect(editing.getState().selected).toBeNull()
  })
})
