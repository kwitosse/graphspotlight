// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createEditCommands,
  createEditHistory,
  type EditCommandsOptions
} from '@graphspotlight/editing'
import { createGraphEngine, type GraphEngine } from '@graphspotlight/engine'
import {
  attachGraphItemList,
  createGraphInputController,
  type GraphInputPolicy
} from '@graphspotlight/interactions'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

const graph = () => ({
  nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 } },
    { id: 'b', label: 'B', position: { x: 100, y: 0 } },
    { id: 'c', label: 'C', position: { x: 200, y: 0 } }
  ],
  edges: [
    { id: 'ab', source: 'a', target: 'b' },
    { id: 'bc', source: 'b', target: 'c' }
  ]
})

let engine: GraphEngine | undefined
let surface: HTMLElement
beforeEach(() => {
  surface = document.createElement('div')
  document.body.append(surface)
})
afterEach(() => {
  engine?.destroy()
  engine = undefined
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function setup(options: Partial<EditCommandsOptions> = {}) {
  const renderer = new CanvasGraphRenderer()
  const own = (engine = createGraphEngine({
    renderer,
    graph: graph(),
    viewport: createViewport({ width: 800, height: 600 })
  }))
  const history = createEditHistory(own.store)
  const commands = createEditCommands(own, { history, ...options })
  const select = (
    selectedNodeIds: readonly string[],
    selectedEdgeIds: readonly string[] = []
  ) =>
    own.setInteractionState({
      ...own.getInteractionState(),
      selectedNodeIds,
      selectedEdgeIds
    })
  const press = (key: string, more: KeyboardEventInit = {}, target = surface) =>
    target.dispatchEvent(
      new KeyboardEvent('keydown', {
        key,
        bubbles: true,
        cancelable: true,
        ...more
      })
    )
  const ids = () => ({
    nodes: own.store.getNodes().map(({ id }) => id),
    edges: own.store.getEdges().map(({ id }) => id)
  })
  const place = (id: string) => own.store.getNode(id)?.position
  const drag = (policy: GraphInputPolicy = {}) => {
    const input = createGraphInputController(own, renderer, { policy })
    const at = (x: number, y = 0, pointerType = 'mouse') => ({
      pointerId: 1,
      pointerType,
      isPrimary: true,
      point: { x: x + 400, y: y + 300 }
    })
    return { input, at }
  }
  return {
    engine: own,
    history,
    commands,
    select,
    press,
    ids,
    place,
    drag,
    selected: () => own.getInteractionState().selectedNodeIds
  }
}

/** Every edit goes back exactly, and forth again. Only the order may differ. */
function undoAndRedo({ engine: own, history }: ReturnType<typeof setup>) {
  const items = () => {
    const { nodes, edges } = own.snapshot()
    return [...nodes, ...edges]
      .map((item) => ({ ...item, index: 0 }))
      .sort((a, b) => a.key.localeCompare(b.key))
  }
  const after = items()
  while (history.getState().canUndo) expect(history.undo().ok).toBe(true)
  const before = createGraphEngine({ graph: graph() })
  const { nodes, edges } = before.snapshot()
  expect(items()).toEqual(
    [...nodes, ...edges]
      .map((item) => ({ ...item, index: 0 }))
      .sort((a, b) => a.key.localeCompare(b.key))
  )
  before.destroy()
  while (history.getState().canRedo) expect(history.redo().ok).toBe(true)
  expect(items()).toEqual(after)
}

describe('edit commands', () => {
  it('copies, pastes further along each time and selects the copies', () => {
    const all = setup()
    const { commands, select, place, selected, ids } = all
    select(['a', 'b'])
    expect(commands.run('copy').ok).toBe(true)
    commands.run('paste')
    expect(selected()).toEqual(['a-copy', 'b-copy'])
    expect(place('b-copy')).toEqual({ x: 140, y: 40 })
    commands.run('paste')
    expect(place('b-copy-2')).toEqual({ x: 180, y: 80 })
    expect(ids().edges).toEqual(['ab', 'bc', 'ab-copy', 'ab-copy-2'])
    undoAndRedo(all)
  })

  it('pastes into the view when the originals are elsewhere', () => {
    const { engine, commands, select, place } = setup()
    select(['a', 'b'])
    commands.run('copy')
    engine.setViewport({ center: { x: 5000, y: 100 } })
    commands.run('paste')
    expect(place('a-copy')).toEqual({ x: 4950, y: 100 })
    expect(place('b-copy')).toEqual({ x: 5050, y: 100 })
  })

  it('cuts, duplicates and deletes in one step each', () => {
    const all = setup()
    const { commands, select, ids, history, selected } = all
    select(['b'])
    commands.run('duplicate')
    expect(ids().nodes).toContain('b-copy')
    commands.run('delete')
    expect(ids().nodes).toEqual(['a', 'b', 'c'])
    select(['b'])
    commands.run('cut')
    expect(ids()).toEqual({ nodes: ['a', 'c'], edges: [] })
    expect(selected()).toEqual([])
    commands.run('paste')
    expect(ids().nodes).toEqual(['a', 'c', 'b-copy'])
    select([], [])
    expect(history.getState()).toMatchObject({
      undoCount: 4,
      undoLabel: 'Paste'
    })
    undoAndRedo(all)
  })

  it('deletes edges alone and selects everything', () => {
    const all = setup()
    const { commands, select, ids, selected, engine } = all
    select([], ['ab'])
    commands.run('delete')
    expect(ids()).toEqual({ nodes: ['a', 'b', 'c'], edges: ['bc'] })
    commands.run('select-all')
    expect(selected()).toEqual(['a', 'b', 'c'])
    expect(engine.getInteractionState().selectedEdgeIds).toEqual(['bc'])
    undoAndRedo(all)
  })

  it('says why nothing happened', () => {
    const onResult = vi.fn()
    let readOnly = false
    const { commands, history, select } = setup({
      onResult,
      canRun: (command) => !readOnly || command === 'copy'
    })
    const reason = (command: Parameters<typeof commands.run>[0]) => {
      const result = commands.run(command)
      return result.ok ? null : result.reason
    }
    expect(reason('copy')).toBe('empty')
    expect(reason('paste')).toBe('empty')
    expect(reason('delete')).toBe('empty')
    expect(reason('undo')).toBe('empty')
    select(['a'])
    const open = history.begin('Open')
    expect(reason('delete')).toBe('busy')
    expect(reason('undo')).toBe('busy')
    open.end()
    readOnly = true
    expect(reason('delete')).toBe('blocked')
    expect(reason('copy')).toBe(null)
    expect(onResult).toHaveBeenCalledTimes(8)
  })

  it('leaves the selection to an app that owns it', () => {
    const onSelect = vi.fn()
    const { commands, select, selected } = setup({ onSelect })
    select(['a'])
    commands.run('duplicate')
    expect(onSelect).toHaveBeenCalledWith({ nodeIds: ['a-copy'], edgeIds: [] })
    expect(selected()).toEqual(['a'])
  })
})

describe('keys', () => {
  it('runs each command with its usual keys', () => {
    const onResult = vi.fn()
    const { commands, press, select } = setup({ onResult })
    commands.bindKeys(surface)
    select(['a'])
    for (const [key, more] of [
      ['a', { ctrlKey: true }],
      ['c', { metaKey: true }],
      ['V', { ctrlKey: true }],
      ['d', { ctrlKey: true }],
      ['z', { ctrlKey: true }],
      ['Z', { ctrlKey: true, shiftKey: true }],
      ['x', { ctrlKey: true }],
      ['Delete', {}],
      ['Backspace', {}]
    ] as const)
      press(key, more)
    expect(onResult.mock.calls.map(([{ command }]) => command)).toEqual([
      'select-all',
      'copy',
      'paste',
      'duplicate',
      'undo',
      'redo',
      'cut',
      'delete',
      'delete'
    ])
  })

  it('takes other keys, no keys, and leaves fields and handled keys alone', () => {
    const onResult = vi.fn()
    const { commands, press, select } = setup({ onResult })
    const stop = commands.bindKeys(surface, {
      delete: 'Alt+X',
      duplicate: false
    })
    select(['a'])
    press('Delete')
    press('d', { ctrlKey: true })
    const field = document.createElement('input')
    surface.append(field)
    press('a', { ctrlKey: true }, field)
    const handled = document.createElement('div')
    handled.addEventListener('keydown', (event) => event.preventDefault())
    surface.append(handled)
    press('a', { ctrlKey: true }, handled)
    expect(onResult).not.toHaveBeenCalled()
    press('x', { altKey: true })
    expect(onResult).toHaveBeenCalledOnce()
    expect(surface.tabIndex).toBe(-1)
    stop()
    expect(surface.hasAttribute('tabindex')).toBe(false)
    press('x', { altKey: true })
    expect(onResult).toHaveBeenCalledOnce()
  })

  it('shares copies through the clipboard of the system when asked', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const { commands, press, select, ids } = setup({ systemClipboard: true })
    commands.bindKeys(surface)
    select(['a'])
    press('c', { ctrlKey: true })
    await Promise.resolve()
    const text = (writeText.mock.calls as unknown as string[][])[0]![0]!
    const paste = (content: string) => {
      press('v', { ctrlKey: true })
      const event = new Event('paste', { bubbles: true, cancelable: true })
      surface.dispatchEvent(
        Object.assign(event, { clipboardData: { getData: () => content } })
      )
    }
    paste(text)
    expect(ids().nodes).toHaveLength(4)
    // From another tab.
    paste(text.replaceAll('"a"', '"other"'))
    expect(ids().nodes.at(-1)).toBe('other-copy')
    // Words from somewhere else are no graph.
    paste('Hello')
    expect(ids().nodes).toHaveLength(5)
  })

  it('leaves a later paste alone when the clipboard refused the copy', () => {
    vi.useFakeTimers()
    vi.stubGlobal('navigator', {
      clipboard: { writeText: () => Promise.reject(new Error('Denied')) }
    })
    const { commands, press, select, ids } = setup({ systemClipboard: true })
    commands.bindKeys(surface)
    select(['a'])
    press('c', { ctrlKey: true })
    press('v', { ctrlKey: true })
    vi.runAllTimers()
    expect(ids().nodes).toHaveLength(4)

    const field = document.body.appendChild(document.createElement('input'))
    const paste = Object.assign(
      new Event('paste', { bubbles: true, cancelable: true }),
      { clipboardData: { getData: () => 'Hello' } }
    )
    field.dispatchEvent(paste)
    expect(paste.defaultPrevented).toBe(false)
    expect(ids().nodes).toHaveLength(4)
    vi.useRealTimers()
  })

  it('leaves copy and cut to the browser while text is marked', () => {
    const { commands, press, select, ids } = setup()
    commands.bindKeys(surface)
    select(['a'])
    const note = document.body.appendChild(document.createElement('p'))
    note.textContent = 'Details'
    getSelection()!.selectAllChildren(note)
    // False means that the page took the key.
    expect(press('c', { ctrlKey: true })).toBe(true)
    expect(press('x', { ctrlKey: true })).toBe(true)
    expect(ids().nodes).toHaveLength(3)
    // A press on the graph clears the mark.
    surface.addEventListener('pointerdown', (event) => event.preventDefault())
    surface.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, cancelable: true })
    )
    expect(press('x', { ctrlKey: true })).toBe(false)
    expect(ids().nodes).toHaveLength(2)
  })
})

describe('moves', () => {
  it.each(['mouse', 'touch', 'pen'])('records a drag with %s', (type) => {
    const all = setup()
    const { drag, history, place } = all
    const { input, at } = drag()
    input.pointerDown(at(100, 0, type))
    input.pointerMove(at(130, 20, type))
    input.pointerMove(at(150, 40, type))
    input.pointerUp(at(150, 40, type))
    expect(place('b')).toEqual({ x: 150, y: 40 })
    expect(history.getState()).toMatchObject({
      undoCount: 1,
      undoLabel: 'Move'
    })
    undoAndRedo(all)
  })

  it('records a drag of the selection as one step', () => {
    const all = setup()
    const { drag, history, select } = all
    select(['a', 'b'])
    const { input, at } = drag({ dragSelectedNodes: true })
    input.pointerDown(at(0))
    input.pointerMove(at(30, 20))
    input.pointerUp(at(30, 20))
    expect(history.getState().undoCount).toBe(1)
    undoAndRedo(all)
  })

  it('records a drag that something interrupted, unless the node went back', () => {
    const kept = setup()
    const first = kept.drag()
    first.input.pointerDown(first.at(100))
    first.input.pointerMove(first.at(150))
    first.input.pointerCancel(1)
    expect(kept.place('b')).toEqual({ x: 150, y: 0 })
    expect(kept.history.getState().undoCount).toBe(1)
    undoAndRedo(kept)
    kept.engine.destroy()

    const back = setup()
    const second = back.drag({ dragCancelBehavior: 'restore' })
    second.input.pointerDown(second.at(100))
    second.input.pointerMove(second.at(150))
    second.input.pointerCancel(1)
    expect(back.history.getState().undoCount).toBe(0)
  })

  it('joins the steps of a held arrow key', () => {
    const all = setup()
    const { engine, history, press, place } = all
    const handle = attachGraphItemList(surface, engine, {})
    const list = surface.querySelector<HTMLElement>('[role=listbox]')!
    list.focus()
    const now = vi.spyOn(Date, 'now').mockReturnValue(1000)
    press('ArrowRight', { shiftKey: true }, list)
    press('ArrowRight', { shiftKey: true }, list)
    expect(place('a')).toEqual({ x: 20, y: 0 })
    expect(history.getState().undoCount).toBe(1)
    now.mockReturnValue(5000)
    press('ArrowDown', { shiftKey: true }, list)
    expect(history.getState().undoCount).toBe(2)
    undoAndRedo(all)
    handle()
  })

  it('leaves moves to an app that records them', () => {
    const { drag, history } = setup({ recordMoves: false })
    const { input, at } = drag()
    input.pointerDown(at(100))
    input.pointerMove(at(150))
    input.pointerUp(at(150))
    expect(history.getState().undoCount).toBe(0)
  })
})

describe('layouts', () => {
  it('undoes edits after a layout has moved the nodes', async () => {
    const { engine, history, select, commands, ids, drag, place } = setup()
    const { input, at } = drag()
    input.pointerDown(at(100))
    input.pointerMove(at(150))
    input.pointerUp(at(150))
    select(['a'])
    commands.run('duplicate')
    await engine.startLayout(createHierarchicalLayout()).finished
    expect(place('a-copy')).not.toEqual({ x: 40, y: 40 })
    expect(history.undo().ok).toBe(true)
    expect(ids().nodes).toEqual(['a', 'b', 'c'])
    // The person put b back, wherever the layout had it.
    expect(history.undo().ok).toBe(true)
    expect(place('b')).toEqual({ x: 100, y: 0 })
    expect(history.redo().ok).toBe(true)
    expect(place('b')).toEqual({ x: 150, y: 0 })
  })

  it('undoes in the middle of a layout transition', async () => {
    const frames = new Map<number, (time: number) => void>()
    let now = 0
    const scheduler = {
      now: () => now,
      requestFrame(callback: (time: number) => void) {
        frames.set(frames.size + 1, callback)
        return frames.size
      },
      cancelFrame: (id: unknown) => void frames.delete(id as number)
    }
    const advance = (ms: number) => {
      now += ms
      const due = [...frames.values()]
      frames.clear()
      for (const run of due) run(now)
    }
    const { engine, history, select, commands, ids, place } = setup()
    select(['a'])
    commands.run('duplicate')
    // This one changes the graph only at its end.
    const transition = engine.animateLayoutResult(
      {
        positions: ['a', 'b', 'c', 'a-copy'].map((id, x) => ({
          id,
          position: { x: x * 50, y: 300 }
        })),
        bounds: null
      },
      { durationMs: 100, scheduler }
    )
    advance(50)
    expect(history.undo().ok).toBe(true)
    advance(50)
    expect(await transition.finished).toEqual({ status: 'cancelled' })
    expect(ids().nodes).toEqual(['a', 'b', 'c'])
    expect(place('b')).toEqual({ x: 100, y: 0 })

    // This one holds the result from the start and only glides there.
    commands.run('duplicate')
    history.undo()
    expect(history.redo().ok).toBe(true)
    engine.setLayout(createHierarchicalLayout())
    await engine.runLayout({ animate: { durationMs: 100, scheduler } })
    advance(50)
    expect(history.undo().ok).toBe(true)
    advance(50)
    expect(ids().nodes).toEqual(['a', 'b', 'c'])
  })

  it.each(['add and rename', 'move twice'])(
    'undoes and redoes both steps around a layout: %s',
    (steps) => {
      const all = setup()
      const { engine: own, history, place } = all
      const arrange = (id: string) =>
        own.store.updateNodePositions([{ id, position: { x: 50, y: 0 } }], {
          source: 'layout'
        })
      const move = (x: number) =>
        history.apply('Move', [
          { type: 'update-node-position', id: 'a', position: { x, y: 0 } }
        ])
      if (steps === 'move twice') {
        move(10)
        arrange('a')
        move(80)
      } else {
        history.apply('Add', [
          { type: 'add-node', node: { id: 'd', position: { x: 10, y: 0 } } }
        ])
        arrange('d')
        history.apply('Rename', [
          { type: 'update-node-label', id: 'd', label: 'New' }
        ])
      }
      for (let round = 0; round < 2; round++) {
        expect([history.undo().ok, history.undo().ok]).toEqual([true, true])
        expect(place('a')).toEqual({ x: 0, y: 0 })
        expect([history.redo().ok, history.redo().ok]).toEqual([true, true])
      }
      if (steps === 'move twice') expect(place('a')).toEqual({ x: 80, y: 0 })
      else expect(own.store.getNode('d')?.label).toBe('New')

      // A place from the app still counts.
      history.undo()
      own.store.updateNodePosition(steps === 'move twice' ? 'a' : 'd', {
        x: 99,
        y: 0
      })
      expect(history.redo()).toMatchObject({ ok: false, reason: 'conflict' })
    }
  )

  it('still refuses to overwrite a place that the app has set', async () => {
    const { engine, history, select, commands } = setup()
    select(['a'])
    commands.run('duplicate')
    await engine.startLayout(createHierarchicalLayout()).finished
    engine.store.updateNodePosition('a-copy', { x: 1, y: 2 })
    expect(history.undo()).toMatchObject({ ok: false, reason: 'conflict' })
  })
})
