// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGraphEngine, type GraphEngine } from '@graphspotlight/engine'
import {
  attachGraphInput,
  createGraphInputController,
  createGraphInputModes,
  createSelectionState,
  expandSelection,
  type GraphInputPolicy,
  type GraphPointerInput
} from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  createEdgeBundlingRenderer,
  createViewport,
  type GraphRenderer
} from '@graphspotlight/renderer'

let engine: GraphEngine | undefined
let surface: HTMLElement
beforeEach(() => {
  surface = document.body.appendChild(document.createElement('div'))
})
afterEach(() => {
  engine?.destroy()
  engine = undefined
  document.body.innerHTML = ''
  vi.useRealTimers()
})

/** Three nodes on top of each other at the origin, over an edge. */
function pile(renderer: GraphRenderer = new CanvasGraphRenderer()) {
  return (engine = createGraphEngine({
    renderer,
    graph: {
      nodes: [
        { id: 'bottom', position: { x: 0, y: 0 } },
        { id: 2, position: { x: 2, y: 0 } },
        { id: 'top', position: { x: 4, y: 0 } },
        { id: 'left', position: { x: -200, y: 0 } },
        { id: 'right', position: { x: 200, y: 0 } }
      ],
      edges: [{ id: 'line', source: 'left', target: 'right' }]
    },
    viewport: createViewport({ width: 800, height: 600 })
  }))
}
const middle = { x: 402, y: 300 }
const names = (own: GraphEngine, point = middle) =>
  own
    .pickAll(point)
    .map((item) =>
      item.type === 'node'
        ? item.nodeId
        : item.type === 'edge'
          ? item.edgeId
          : item.type
    )

describe('pickAll', () => {
  it('lists the items at a point from top to bottom', () => {
    const own = pile()
    expect(names(own)).toEqual(['top', 2, 'bottom', 'line'])
    expect(names(own, { x: 300, y: 300 })).toEqual(['line'])
    expect(names(own, { x: 300, y: 100 })).toEqual([])
    expect(own.pick(middle)).toMatchObject({ type: 'node', nodeId: 'top' })
  })

  it('works through a wrapping renderer, and with one that knows no filter', () => {
    const own = pile(createEdgeBundlingRenderer(new CanvasGraphRenderer()))
    expect(names(own)).toEqual(['top', 2, 'bottom', 'line'])
    own.destroy()

    const renderer = new CanvasGraphRenderer()
    const pick = renderer.pick.bind(renderer)
    renderer.pick = (point, snapshot) => pick(point, snapshot)
    expect(names(pile(renderer))).toEqual(['top'])
  })
})

describe('selectBehind', () => {
  function setup(policy: GraphInputPolicy, own = pile()) {
    const onClick = vi.fn()
    const input = createGraphInputController(own, own, { policy, onClick })
    const click = (more: Partial<GraphPointerInput> = {}) => {
      const at = { pointerId: 1, pointerType: 'mouse', point: middle, ...more }
      input.pointerDown(at)
      input.pointerUp(at)
      const { selectedNodeIds, selectedEdgeIds } = own.getInteractionState()
      return [...selectedNodeIds, ...selectedEdgeIds]
    }
    return { click, onClick }
  }

  it('goes down with each Alt click and starts again at the top', () => {
    const { click, onClick } = setup({ selectBehind: true })
    const alt = { altKey: true }
    expect(click()).toEqual(['top'])
    expect(click(alt)).toEqual([2])
    expect(onClick.mock.calls.at(-1)![0]).toMatchObject({ nodeId: 2 })
    expect(click(alt)).toEqual(['bottom'])
    expect(click(alt)).toEqual(['line'])
    expect(click(alt)).toEqual(['top'])
    // A plain click and other keys keep their meaning.
    click(alt)
    expect(click({ altKey: true, shiftKey: true })).toEqual(['top'])
    expect(click(alt)).toEqual([2])
    expect(click()).toEqual(['top'])
    // Next to the pile there is nothing to go down to.
    expect(click({ ...alt, point: { x: 300, y: 100 } })).toEqual([])
  })

  it('is off unless asked for', () => {
    const { click } = setup({})
    click()
    expect(click({ altKey: true })).toEqual(['top'])
  })
})

describe('expandSelection', () => {
  const graph = () => {
    engine = createGraphEngine({
      graph: {
        nodes: ['a', 'b', 'c', 'd'].map((id) => ({ id })),
        edges: [
          { id: 'ab', source: 'a', target: 'b' },
          { id: 'bc', source: 'b', target: 'c' },
          { id: 'db', source: 'd', target: 'b', directed: false }
        ]
      }
    })
    return engine
  }
  const start = createSelectionState({ selectedNodeIds: ['b'] })

  it('goes one step with every call', () => {
    const own = graph()
    const one = expandSelection(
      own.snapshot(),
      createSelectionState({ selectedNodeIds: ['a'] })
    )
    expect(one.state).toEqual({
      selectedNodeIds: ['a', 'b'],
      selectedEdgeIds: ['ab']
    })
    const two = expandSelection(own.snapshot(), one.state).state
    expect(two.selectedNodeIds).toEqual(['a', 'b', 'c', 'd'])
    expect(expandSelection(own.snapshot(), two).changed).toBe(false)
  })

  it('follows a direction, and edges without one both ways', () => {
    const own = graph()
    const ids = (direction: 'out' | 'in') =>
      expandSelection(own.snapshot(), start, { direction }).state
        .selectedNodeIds
    expect(ids('out')).toEqual(['b', 'c', 'd'])
    expect(ids('in')).toEqual(['b', 'a', 'd'])
  })

  it('adds the ends of a selected edge and skips what a filter hides', () => {
    const own = graph()
    expect(
      expandSelection(
        own.snapshot(),
        createSelectionState({ selectedEdgeIds: ['bc'] })
      ).state
    ).toEqual({ selectedNodeIds: ['b', 'c'], selectedEdgeIds: ['bc'] })
    own.setViewFilters([
      {
        id: 'no-c',
        kind: 'node-filter',
        predicate: ({ id }) => id !== 'c'
      }
    ])
    expect(
      expandSelection(own.viewSnapshot(), start).state.selectedNodeIds
    ).toEqual(['b', 'a', 'd'])
  })
})

describe('input modes', () => {
  const key = (
    type: 'keydown' | 'keyup',
    name: string,
    target: EventTarget = surface,
    more: KeyboardEventInit = {}
  ) =>
    target.dispatchEvent(
      new KeyboardEvent(type, {
        key: name,
        bubbles: true,
        cancelable: true,
        ...more
      })
    )
  const keys = {
    press: { v: 'select', h: 'hand' },
    hold: { Space: 'hand' }
  } as const

  it('switches, holds and goes back', () => {
    const modes = createGraphInputModes({ base: { panInertia: true } })
    const onChange = vi.fn()
    modes.onChange(onChange)
    expect(modes.getMode()).toBe('select')
    expect(modes.policy()).toMatchObject({
      panInertia: true,
      regionSelection: { activation: 'background' }
    })
    expect(modes.policy()).toBe(modes.policy())
    const release = modes.hold('hand')
    modes.setMode('hand')
    release()
    release()
    expect(modes.getMode()).toBe('hand')
    expect(onChange.mock.calls).toEqual([['hand']])
    expect(() => modes.setMode('pen' as never)).toThrow('pen')
  })

  it('takes modes of the app', () => {
    const modes = createGraphInputModes({
      modes: { read: { drag: false }, edit: { drag: true } },
      initial: 'edit'
    })
    expect(modes.policy()).toEqual({ drag: true })
    modes.setMode('read')
    expect(modes.policy()).toEqual({ drag: false })
  })

  it('follows keys, but not in fields and on buttons', () => {
    const modes = createGraphInputModes()
    const stop = modes.bindKeys(surface, keys)
    key('keydown', 'h')
    expect(modes.getMode()).toBe('hand')
    key('keydown', 'V', surface, { shiftKey: true })
    expect(modes.getMode()).toBe('select')
    key('keydown', 'h', surface, { ctrlKey: true })
    expect(modes.getMode()).toBe('select')
    expect(key('keydown', ' ')).toBe(false)
    expect(key('keydown', ' ', surface, { repeat: true })).toBe(false)
    expect(modes.getMode()).toBe('hand')
    key('keyup', ' ', document.body)
    expect(modes.getMode()).toBe('select')

    const field = surface.appendChild(document.createElement('input'))
    const button = surface.appendChild(document.createElement('button'))
    expect(key('keydown', 'h', field)).toBe(true)
    expect(key('keydown', ' ', button)).toBe(true)
    expect(modes.getMode()).toBe('select')
    key('keydown', 'h', button)
    expect(modes.getMode()).toBe('hand')

    modes.setMode('select')
    key('keydown', ' ')
    // The page lost the focus while the key was down.
    window.dispatchEvent(new Event('blur'))
    expect(modes.getMode()).toBe('select')
    key('keydown', ' ')
    stop()
    expect(modes.getMode()).toBe('select')
    key('keydown', 'h')
    expect(modes.getMode()).toBe('select')
  })

  it('switches before the next press, however soon it comes', () => {
    vi.useFakeTimers()
    const modes = createGraphInputModes()
    modes.bindKeys(surface, keys)
    const pointer = (type: string) =>
      surface.dispatchEvent(
        new PointerEvent(type, { pointerId: 1, bubbles: true })
      )
    key('keydown', ' ')
    pointer('pointerdown')
    key('keyup', ' ')
    pointer('pointerup')
    expect(modes.getMode()).toBe('hand')
    // No timer has run yet.
    pointer('pointerdown')
    expect(modes.getMode()).toBe('select')
    pointer('pointerup')
    vi.runAllTimers()
    expect(modes.getMode()).toBe('select')
  })

  it('waits for the end of a drag', () => {
    vi.useFakeTimers()
    const own = pile()
    const modes = createGraphInputModes()
    modes.bindKeys(document.body, keys)
    attachGraphInput(surface, own, own, { policy: modes.policy })
    const pointer = (type: string, x: number) =>
      surface.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 1,
          pointerType: 'mouse',
          isPrimary: true,
          button: 0,
          buttons: type === 'pointerup' ? 0 : 1,
          clientX: x,
          clientY: 300,
          bubbles: true,
          cancelable: true
        })
      )
    const place = () => own.store.getNode('right')!.position!.x
    pointer('pointerdown', 600)
    pointer('pointermove', 620)
    key('keydown', ' ')
    pointer('pointermove', 650)
    expect(place()).toBe(250)
    pointer('pointerup', 650)
    vi.runAllTimers()
    expect(modes.getMode()).toBe('hand')

    // The hand moves the graph, even from a node.
    pointer('pointerdown', 650)
    pointer('pointermove', 600)
    key('keyup', ' ')
    pointer('pointermove', 550)
    pointer('pointerup', 550)
    expect(place()).toBe(250)
    expect(own.getViewport().center.x).toBe(100)
    vi.runAllTimers()
    expect(modes.getMode()).toBe('select')
    modes.dispose()
  })
})
