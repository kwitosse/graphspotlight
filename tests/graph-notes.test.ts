// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  attachGraphNotes,
  createGraphEngine,
  type GraphEngine,
  type GraphNotesHandle,
  type GraphNotesOptions
} from '@graphspotlight/engine'
import { Graph, GraphNotes, type GraphNotesRef } from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  createGraphAnnotationLayer,
  createGraphAnnotations,
  parseGraphAnnotations,
  type GraphAnnotation,
  type GraphAnnotations,
  type GraphLayerContext,
  type RenderSnapshot
} from '@graphspotlight/renderer'

const types = [
  { id: 'risk', name: 'Risk', color: '#b91c1c' },
  { id: 'idea', name: 'Idea', color: '#15803d' }
]
const slow: GraphAnnotation = {
  id: 'slow',
  text: 'Slow since Monday',
  anchor: { type: 'node', id: 'api' },
  screenOffset: { x: 0, y: -80 },
  type: 'risk',
  author: 'Mira',
  createdAt: 1000
}
const cache: GraphAnnotation = {
  id: 'cache',
  text: 'Try a cache',
  anchor: { type: 'edge', id: 'reads' },
  type: 'idea',
  author: 'Ana',
  createdAt: 3000,
  state: 'done',
  collapsed: true
}
const plain: GraphAnnotation = {
  id: 'plain',
  text: 'Draw this larger',
  anchor: { type: 'world', position: { x: 0, y: 200 } }
}
const drawing: GraphAnnotation = {
  id: 'zone',
  text: '',
  anchor: { type: 'world', position: { x: 0, y: 0 } },
  shape: { type: 'box', size: { width: 10, height: 10 } }
}

let host: HTMLElement
let element: HTMLElement
let engine: GraphEngine
let renderer: CanvasGraphRenderer
let notes: GraphAnnotations
let control: GraphNotesHandle

const settle = (milliseconds = 60) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds))
const all = <T extends HTMLElement>(selector: string) => [
  ...document.querySelectorAll<T>(selector)
]
const button = (name: string) =>
  all<HTMLButtonElement>('button').find(
    ({ textContent, style }) => textContent === name && style.display !== 'none'
  )!
const rows = () =>
  all('li > button').map(
    (row) =>
      `${row.children[0]!.textContent} ${row.children[1]!.children[0]!.textContent}`
  )
const facts = () =>
  all('li > button').map((row) => row.children[1]!.children[1]!.textContent)
const row = (text: string) =>
  all<HTMLButtonElement>('li > button').find(({ textContent }) =>
    textContent!.includes(text)
  )!
const choose = (name: string, value: string) => {
  const select = all<HTMLSelectElement>('select').find(
    (select) =>
      select.getAttribute('aria-label') === name && !select.closest('form')
  )!
  select.value = value
  select.dispatchEvent(new Event('change'))
}
const write = (text: string) => {
  const field = document.querySelector('textarea')!
  field.value = text
  field.dispatchEvent(new Event('input'))
}
const find = (id: string) =>
  notes.getState().annotations.find((note) => note.id === id)
/** Everything the layer of the control writes into the picture. */
const drawnTexts = (): string[] => {
  const spy = vi.spyOn(CanvasGraphRenderer.prototype, 'render')
  engine.render()
  const [snapshot] = spy.mock.lastCall as [RenderSnapshot]
  spy.mockRestore()
  return layers
    .at(-1)!
    .svg({ snapshot, viewport: engine.getViewport() } as GraphLayerContext)
    .flatMap((mark) => ('text' in mark ? [String(mark.text)] : []))
}
let layers: {
  svg(context: GraphLayerContext): readonly object[]
}[]

const attach = async (options: Partial<GraphNotesOptions> = {}) => {
  control = attachGraphNotes(element, engine, {
    notes,
    types,
    author: 'Lee',
    defaultOpen: true,
    formatTime: (time) => `t${time}`,
    ...options
  })
  // The code loads on demand, which takes longer on a busy machine.
  await vi.waitFor(
    () => expect(element.childElementCount).toBeGreaterThan(0),
    5000
  )
  await settle()
}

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
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1200)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(900)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 1200, 900)
  )
  // Camera moves end at once.
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduced-motion')
  }))
  layers = []
  const addLayer = CanvasGraphRenderer.prototype.addLayer
  vi.spyOn(CanvasGraphRenderer.prototype, 'addLayer').mockImplementation(
    function (this: CanvasGraphRenderer, layer) {
      layers.push(layer as never)
      return addLayer.call(this, layer)
    }
  )
  host = document.createElement('div')
  element = document.createElement('div')
  document.body.append(host, element)
  renderer = new CanvasGraphRenderer()
  engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'api', label: 'API', position: { x: -100, y: 0 } },
        { id: 'db', label: 'Database', position: { x: 100, y: 0 } }
      ],
      edges: [{ id: 'reads', source: 'api', target: 'db', directed: true }]
    },
    renderer
  })
  engine.mount(host)
  engine.render()
  notes = createGraphAnnotations({
    version: 1,
    annotations: [slow, drawing, cache, plain]
  })
})
afterEach(() => {
  engine.destroy()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

describe('details of a note', () => {
  it('keeps them in the stored document, and old documents as they are', () => {
    const stored = JSON.parse(JSON.stringify(notes.capture()))
    expect(parseGraphAnnotations(stored).annotations).toEqual([
      slow,
      drawing,
      cache,
      plain
    ])
  })

  it.each([
    [{ type: '' }, /type/],
    [{ author: 7 }, /author/],
    [{ createdAt: '2027-05-01' }, /milliseconds/],
    [{ createdAt: NaN }, /milliseconds/],
    [{ state: 'closed' }, /'open' or 'done'/],
    [{ collapsed: 'yes' }, /true or false/]
  ])('rejects %o', (details, message) => {
    expect(() =>
      parseGraphAnnotations({
        version: 1,
        annotations: [{ ...plain, ...details }]
      })
    ).toThrow(message)
  })

  it('rejects types that nobody could tell apart', () => {
    const create = (types: { id: string; name: string; color?: string }[]) =>
      createGraphAnnotationLayer({
        id: 'x',
        registry: notes,
        sourceContext: () => null as never,
        types
      })
    expect(() => create([types[0]!, types[0]!])).toThrow(/Two types/)
    expect(() => create([{ id: 'a', name: '' }])).toThrow(/a name/)
    expect(() => create([{ id: 'a', name: 'A', color: 'red' }])).toThrow(/hex/)
  })
})

describe('attachGraphNotes', () => {
  it('lists every note with its number and leaves out drawings without text', async () => {
    await attach()
    expect(rows()).toEqual([
      '1 Slow since Monday',
      '2 Try a cache',
      '3 Draw this larger'
    ])
    expect(facts()).toEqual([
      'Risk · API · Mira · t1000',
      '✓ Done · Idea · API → Database · Ana · t3000',
      ''
    ])
    expect(button('Notes2 open▴')).toBeDefined()
  })

  it('draws numbers, names of types and badges', async () => {
    await attach()
    expect(drawnTexts()).toEqual([
      '1 · Risk',
      'Slow since Monday',
      '2 ✓',
      '3',
      'Draw this larger'
    ])
  })

  it('filters the list and the graph alike', async () => {
    await attach()
    choose('State', 'open')
    expect(rows()).toEqual(['1 Slow since Monday', '3 Draw this larger'])
    expect(drawnTexts()).not.toContain('2 ✓')
    choose('Type', 'risk')
    expect(rows()).toEqual(['1 Slow since Monday'])
    expect(drawnTexts()).toEqual(['1 · Risk', 'Slow since Monday'])
    choose('State', 'done')
    expect(rows()).toEqual([])
    expect(element.textContent).toContain('No matching notes')
    // The app asks for a note that the choices hide.
    control.goTo('plain')
    expect(rows()).toHaveLength(3)
  })

  it('sorts by time, type and author, with missing values last', async () => {
    await attach()
    const order = (value: string) => {
      choose('Sort', value)
      return rows().map((text) => text[0])
    }
    expect(order('newest')).toEqual(['2', '1', '3'])
    expect(order('type')).toEqual(['1', '2', '3'])
    expect(order('author')).toEqual(['2', '1', '3'])
    expect(order('number')).toEqual(['1', '2', '3'])
  })

  it('leads to the place of a note', async () => {
    await attach()
    row('Try a cache').click()
    expect(engine.getInteractionState().selectedEdgeIds).toEqual(['reads'])
    engine.setViewport({ center: { x: 5000, y: 5000 } })
    row('Draw this larger').click()
    await settle()
    const { center } = engine.getViewport()
    expect(Math.hypot(center.x, center.y - 200)).toBeLessThan(700)
    // A place in the graph is no selection, so the old one stays.
    expect(engine.getInteractionState().selectedEdgeIds).toEqual(['reads'])
  })

  it('writes a note at the selected node, with author, time and a free place', async () => {
    await attach()
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: ['db']
    })
    button('Add note').click()
    expect(document.querySelector('form')!.textContent).toContain('At Database')
    expect(button('Save').disabled).toBe(true)
    write('  Needs more memory ')
    const type = document.querySelector<HTMLSelectElement>('form select')!
    type.value = 'risk'
    button('Save').click()
    const note = notes.getState().annotations.at(-1)!
    expect(note).toMatchObject({
      text: 'Needs more memory',
      anchor: { type: 'node', id: 'db' },
      type: 'risk',
      author: 'Lee',
      state: 'open'
    })
    expect(Math.abs(note.createdAt! - Date.now())).toBeLessThan(5000)
    expect(note.screenOffset!.y).toBeLessThan(-20)
    expect(rows().at(-1)).toBe('4 Needs more memory')
    expect(document.activeElement).toBe(row('Needs more memory'))
  })

  it('changes, moves and shrinks a note and marks it as done', async () => {
    await attach()
    row('Slow').click()
    button('Edit').click()
    expect(document.querySelector('textarea')!.value).toBe(slow.text)
    write('Slow since Tuesday')
    button('Save').click()
    expect(find('slow')).toEqual({ ...slow, text: 'Slow since Tuesday' })
    button('Shrink').click()
    expect(drawnTexts()).toContain('1')
    button('Show text').click()
    button('Move').click()
    expect(find('slow')!.screenOffset).not.toEqual(slow.screenOffset)
    button('Mark as done').click()
    expect(find('slow')).toMatchObject({ state: 'done', collapsed: true })
    button('Open again').click()
    expect(find('slow')).toMatchObject({ state: 'open', collapsed: false })
  })

  it('brings a deleted note back with its number', async () => {
    await attach()
    row('Slow').click()
    button('Delete').click()
    expect(rows()[0]).toBe('1 Try a cache')
    expect(document.activeElement).toBe(row('Try a cache'))
    button('Undo').click()
    expect(notes.getState().annotations[0]).toEqual(slow)
    expect(rows()[0]).toBe('1 Slow since Monday')
  })

  it('shrinks all notes that show, and opens them again', async () => {
    await attach()
    button('Shrink all').click()
    expect(drawnTexts()).toEqual(['1', '2 ✓', '3'])
    button('Show all texts').click()
    expect(drawnTexts()).toContain('Draw this larger')
  })

  it('says what the registry refuses and keeps the text', async () => {
    notes = createGraphAnnotations(
      { version: 1, annotations: [plain] },
      { maxAnnotations: 1 }
    )
    await attach()
    button('Add note').click()
    write('One too many')
    button('Save').click()
    expect(document.querySelector('[role="status"]')!.textContent).toMatch(
      /limit/
    )
    expect(document.querySelector('textarea')!.value).toBe('One too many')
    expect(rows()).toHaveLength(1)
  })

  it('only shows and shrinks notes with readOnly', async () => {
    await attach({ readOnly: true })
    row('Slow').click()
    for (const name of ['Add note', 'Edit', 'Delete', 'Mark as done', 'Move'])
      expect(button(name)).toBeUndefined()
    control.add()
    expect(document.querySelector('form')!.style.display).toBe('none')
    button('Shrink').click()
    expect(find('slow')!.collapsed).toBe(true)
  })

  it('names what is hidden or gone', async () => {
    await attach()
    engine.setViewFilters([
      { id: 'no-api', kind: 'node-filter', predicate: ({ id }) => id !== 'api' }
    ])
    await settle(200)
    expect(facts()[0]).toContain('API (hidden)')
    engine.setViewFilters([])
    engine.store.removeNode('api')
    await settle(200)
    expect(facts()[0]).toContain('No longer in the graph')
  })

  it('presses and drags notes without giving the graph the press', async () => {
    await attach()
    const pressed = vi.fn()
    host.addEventListener('pointerdown', pressed)
    const { center, width, height } = engine.getViewport()
    const at = {
      clientX: width / 2 - 100 - center.x,
      clientY: height / 2 - 80 - center.y
    }
    const send = (type: string, dx = 0, dy = 0) =>
      host.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          button: 0,
          clientX: at.clientX + dx,
          clientY: at.clientY + dy
        })
      )
    // The layer only knows places after it was drawn.
    engine.render()
    await settle()
    send('pointerdown')
    send('pointermove', 40, 10)
    send('pointerup', 40, 10)
    expect(pressed).not.toHaveBeenCalled()
    expect(find('slow')!.screenOffset).toEqual({ x: 40, y: -70 })
    expect(find('slow')!.collapsed).toBeUndefined()
    await settle()
    send('pointerdown', 40, 10)
    send('pointerup', 40, 10)
    expect(find('slow')!.collapsed).toBe(true)
    send('pointerdown', 300, 300)
    expect(pressed).toHaveBeenCalledTimes(1)
    // A drawing tool gets every press.
    host.setAttribute('data-graphspotlight-drawing', '')
    send('pointerdown', 40, 10)
    expect(pressed).toHaveBeenCalledTimes(2)
  })

  it('leaves the notes and the element as they were', async () => {
    await attach()
    control()
    expect(element.childElementCount).toBe(0)
    expect(element.getAttribute('style')).toBeNull()
    expect(notes.getState().annotations).toHaveLength(4)
    expect(() => notes.upsert({ ...plain, text: 'Later' })).not.toThrow()
  })
})

it('works in React with a ref', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const ref = React.createRef<GraphNotesRef>()
  const root = createRoot(host.appendChild(document.createElement('div')))
  await act(async () => {
    root.render(
      React.createElement(
        Graph,
        { graph: engine.snapshot() as never, layout: null },
        React.createElement(GraphNotes, {
          ref,
          notes,
          types,
          defaultOpen: true
        })
      )
    )
    await settle(300)
  })
  await vi.waitFor(() => expect(rows()).toHaveLength(3), 5000)
  await act(async () => {
    ref.current!.add({ type: 'node', id: 'api' })
    await settle()
  })
  expect(document.querySelector('form')!.textContent).toContain('At API')
  await act(async () => {
    ref.current!.goTo('slow')
    await settle()
  })
  expect(row('Slow').getAttribute('aria-current')).toBe('true')
  await act(async () => root.unmount())
})
