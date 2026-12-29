// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { GRAPHORA_NODE_SIZE_ATTRIBUTE, type Point } from '@graphspotlight/core'
import {
  createDiagramTools,
  createEditHistory,
  createHandleKeys,
  createPortAnchorResolver,
  createPortModel,
  type DiagramToolEvent,
  type PortModelOptions
} from '@graphspotlight/editing'
import {
  createGraphEngine,
  installGraphExtension
} from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  type RenderSnapshot
} from '@graphspotlight/renderer'

const size = {
  [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width: 80, height: 40 }
}

interface Setup {
  readonly bends?: readonly Point[]
  readonly target?: Point
  readonly ports?: Partial<PortModelOptions>
  readonly attributes?: Record<string, string>
}

/** `a` at (-200, 0) and `b`, connected by one selected edge. */
function open({
  bends,
  target = { x: 200, y: 100 },
  ports,
  attributes
}: Setup = {}) {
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
                  ? () => ({ width: 10 })
                  : () => undefined,
              set: () => true
            }
          ) as never
      )
  const container = document.createElement('div')
  container.tabIndex = 0
  container.style.cssText = 'position:relative;width:600px;height:400px'
  document.body.append(container)
  const renderer = new CanvasGraphRenderer()
  let snapshot: RenderSnapshot | undefined
  const render = renderer.render.bind(renderer)
  renderer.render = (value) => render((snapshot = value))
  const model = createPortModel({ rightAngles: true, ...ports })
  const engine = createGraphEngine({
    renderer,
    edgeAnchors: createPortAnchorResolver(model),
    viewport: createViewport({ width: 600, height: 400 }),
    theme: { node: { shape: 'rounded-rect' } },
    graph: {
      nodes: [
        { id: 'a', position: { x: -200, y: 0 } },
        { id: 'b', position: target }
      ].map((node) => ({
        ...node,
        attributes: {
          ...size,
          ports: [
            { id: 'right', side: 'right' },
            { id: 'top', side: 'top' }
          ]
        }
      })),
      edges: [
        {
          id: 'ab',
          source: 'a',
          target: 'b',
          attributes: {
            ...attributes,
            ...(bends && { bends: bends.map(({ x, y }) => ({ x, y })) })
          }
        }
      ]
    },
    interaction: { selectedEdgeIds: ['ab'] }
  })
  engine.mount(container)
  const history = createEditHistory(engine.store)
  const edits: DiagramToolEvent[] = []
  const tools = createDiagramTools({
    renderer,
    container,
    history,
    ports: model,
    onEdit: (event) => edits.push(event)
  })
  installGraphExtension(engine, tools)
  installGraphExtension(engine, createHandleKeys({ container, tools }))
  engine.render()
  const pointer = (type: string, { x, y }: Point) => {
    // The rectangle of the host is empty in happy-dom, so screen is client.
    const box = container.getBoundingClientRect()
    container.dispatchEvent(
      new PointerEvent(type, {
        pointerId: 1,
        isPrimary: true,
        button: 0,
        buttons: 1,
        clientX: box.left + x,
        clientY: box.top + y,
        bubbles: true,
        cancelable: true
      })
    )
    engine.render()
  }
  return {
    engine,
    history,
    edits,
    pointer,
    line: () => {
      engine.render()
      const edge = snapshot!.edges[0]
      return [
        edge.sourceAnchor ?? edge.sourcePoint,
        ...(edge.route?.slice(1, -1) ?? []),
        edge.targetAnchor ?? edge.targetPoint
      ].map(({ x, y }) => [x, y])
    },
    handles: () => tools.getHandles(),
    /** Drags a straight part. The view has its center at (300, 200). */
    drag: (index: number, by: Point) => {
      const { point } = tools.getHandles().find((h) => h.index === index)!
      const to = { x: point.x + by.x, y: point.y + by.y }
      pointer('pointerdown', point)
      pointer('pointermove', to)
      pointer('pointerup', to)
    },
    bends: () => engine.store.getEdge('ab')!.attributes.bends,
    button: (name: string) =>
      container.querySelector<HTMLElement>(`[aria-label^="${name}"]`),
    press: (key: string) => {
      document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
      )
      engine.render()
    },
    close: () => {
      engine.destroy()
      container.remove()
      stub?.mockRestore()
    }
  }
}

const isSquare = (line: readonly number[][]) =>
  line.every(
    ([x, y], at) => at === 0 || line[at - 1][0] === x || line[at - 1][1] === y
  )

describe('right-angled edges', () => {
  it('draws an edge without bends with two corners', () => {
    const view = open()
    expect(view.line()).toEqual([
      [-200, 0],
      [0, 0],
      [0, 100],
      [200, 100]
    ])
    expect(view.bends()).toBeUndefined()
    view.close()
  })

  it('leaves the nodes in the direction of their ports', () => {
    const view = open({
      attributes: { sourcePort: 'right', targetPort: 'top' }
    })
    expect(view.line()).toEqual([
      [-160, 0],
      [200, 0],
      [200, 80]
    ])
    view.close()
  })

  it('keeps right angles and the middle part when a node moves', () => {
    const view = open({
      bends: [
        { x: 50, y: 0 },
        { x: 50, y: 100 }
      ]
    })
    view.engine.store.updateNodePosition('b', { x: 180, y: -60 })
    view.engine.store.updateNodePosition('a', { x: -210, y: 30 })
    expect(view.line()).toEqual([
      [-210, 30],
      [50, 30],
      [50, -60],
      [180, -60]
    ])
    view.close()
  })

  it('squares bends that were set freely', () => {
    const view = open({
      bends: [
        { x: -50, y: 40 },
        { x: 30, y: -70 },
        { x: 90, y: 20 }
      ]
    })
    expect(isSquare(view.line())).toBe(true)
    view.close()
  })

  it('applies only to the edges that the app chooses', () => {
    const view = open({
      ports: { rightAngles: ({ attributes }) => attributes.square === true }
    })
    expect(view.line()).toEqual([
      [-200, 0],
      [200, 100]
    ])
    expect(view.handles().map(({ kind }) => kind)).toEqual(['bend-add'])
    view.close()
  })

  it('answers which edges keep right angles', () => {
    const edge = { id: 'ab', attributes: { square: true } }
    const model = createPortModel({
      rightAngles: ({ attributes }) => attributes.square === true
    })
    expect(model.hasRightAngles?.(edge)).toBe(true)
    expect(createPortModel().hasRightAngles).toBeUndefined()
  })

  it('rejects a rule that is neither a boolean nor a function', () => {
    expect(() => createPortModel({ rightAngles: 'yes' as never })).toThrow(
      'rightAngles must be true, false or a function.'
    )
  })
})

describe('moving a straight part', () => {
  it('takes its neighbors along in one undo step', () => {
    const view = open()
    expect(
      view.handles().map(({ kind, direction }) => [kind, direction])
    ).toEqual([
      ['segment', 'horizontal'],
      ['segment', 'vertical'],
      ['segment', 'horizontal']
    ])
    view.drag(1, { x: 60, y: 25 })
    expect(view.line()).toEqual([
      [-200, 0],
      [60, 0],
      [60, 100],
      [200, 100]
    ])
    expect(view.edits).toEqual([
      { kind: 'bend-move', itemType: 'edge', id: 'ab' }
    ])
    view.history.undo()
    expect(view.bends()).toBeUndefined()
    view.close()
  })

  it('keeps a short piece at the node when the part ends there', () => {
    const view = open()
    view.drag(0, { x: 0, y: -50 })
    const line = view.line()
    expect(line[0]).toEqual([-200, 0])
    // 40 of the node, and 16 more.
    expect(line.slice(1, 4)).toEqual([
      [-144, 0],
      [-144, -50],
      [0, -50]
    ])
    expect(isSquare(line)).toBe(true)
    view.close()
  })

  it('bends a line that is one straight part', () => {
    const view = open({ target: { x: 200, y: 0 } })
    view.drag(0, { x: 0, y: 70 })
    expect(view.line()).toEqual([
      [-200, 0],
      [-144, 0],
      [-144, 70],
      [144, 70],
      [144, 0],
      [200, 0]
    ])
    view.close()
  })

  it('does not change the edge on a click, and goes back on a double click', () => {
    const view = open()
    const { point } = view.handles()[1]
    view.pointer('pointerdown', point)
    view.pointer('pointerup', point)
    expect(view.bends()).toBeUndefined()
    view.drag(1, { x: 60, y: 0 })
    view.pointer('dblclick', view.handles()[1].point)
    expect(view.bends()).toBeUndefined()
    view.close()
  })

  it('works with the keyboard', () => {
    const view = open()
    view.button('Part 1 of 3')!.focus()
    // Along the line, there is nothing to move.
    view.press('ArrowRight')
    expect(view.bends()).toBeUndefined()
    view.press('ArrowDown')
    view.press('ArrowDown')
    view.press('Enter')
    expect(view.line().slice(1, 4)).toEqual([
      [-144, 0],
      [-144, 20],
      [0, 20]
    ])
    // The moved part has another number now and keeps the focus.
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(
      /^Part \d of \d/
    )
    view.press('ArrowDown')
    view.press('Enter')
    expect(view.line()[2]).toEqual([-144, 30])
    view.press('Delete')
    expect(view.bends()).toBeUndefined()
    view.close()
  })
})
