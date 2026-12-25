import { readFileSync } from 'node:fs'
import * as React from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { renderToString } from 'react-dom/server'
import ts from 'typescript'
import { describe, expect, it, vi } from 'vitest'
import { createGraphEngine, type GraphExtension } from '@graphspotlight/engine'
import {
  GraphControls,
  useGraphSelector,
  useGraphExtension,
  type GraphRef
} from '@graphspotlight/react'

const makeEngine = (id = 'a') =>
  createGraphEngine<unknown, unknown>({
    graph: { nodes: [{ id, data: 0 }], edges: [] }
  })
type Engine = ReturnType<typeof makeEngine>

describe('React source selectors', () => {
  it('updates structural selections without rerendering on unrelated source data', () => {
    const engine = makeEngine()
    let renders = 0,
      selections = 0
    const select = (snapshot: ReturnType<Engine['snapshot']> | null) => {
      selections++
      return snapshot?.nodes.length ?? 0
    }
    function Panel() {
      const count = useGraphSelector(engine, select)
      renders++
      return React.createElement('output', null, count)
    }
    let root!: ReactTestRenderer
    act(() => {
      root = create(React.createElement(Panel))
    })
    expect(renders).toBe(1)
    act(() => {
      engine.store.updateNodeData('a', 1)
    })
    expect(renders).toBe(1)
    act(() => {
      engine.store.addNode({ id: 'b', data: 2 })
    })
    expect(root.root.findByType('output').children).toEqual(['2'])
    expect(renders).toBe(2)
    expect(selections).toBe(3)
    act(() => root.unmount())
    engine.destroy()
  })

  it('caches object selections and retains equal values across versions', () => {
    const engine = makeEngine()
    let renders = 0
    const observed: object[] = []
    const select = (snapshot: ReturnType<Engine['snapshot']> | null) => ({
      count: snapshot?.nodes.length ?? 0
    })
    const equal = (a: { count: number }, b: { count: number }) =>
      a.count === b.count
    function Panel() {
      const selected = useGraphSelector(engine, select, { isEqual: equal })
      observed.push(selected)
      renders++
      return React.createElement('output', null, selected.count)
    }
    let root!: ReactTestRenderer
    act(() => {
      root = create(React.createElement(Panel))
    })
    act(() => {
      engine.store.updateNodeData('a', 1)
    })
    expect(renders).toBe(1)
    act(() => {
      engine.store.addNode({ id: 'b', data: 1 })
    })
    expect(renders).toBe(2)
    expect(observed[1]).not.toBe(observed[0])
    act(() => root.unmount())
    engine.destroy()
  })

  it('does not allocate another source snapshot for same-version reads', () => {
    const engine = makeEngine()
    const snapshot = vi.spyOn(engine, 'snapshot')
    const select = (source: ReturnType<Engine['snapshot']> | null) =>
      source?.nodes.length ?? 0
    function Panel() {
      return React.createElement(
        'output',
        null,
        useGraphSelector(engine, select)
      )
    }
    let root!: ReactTestRenderer
    act(() => {
      root = create(React.createElement(Panel))
    })
    expect(snapshot).toHaveBeenCalledTimes(1)
    act(() => root.update(React.createElement(Panel)))
    expect(snapshot).toHaveBeenCalledTimes(1)
    act(() => engine.store.addNode({ id: 'next' }))
    expect(root.root.findByType('output').children).toEqual(['2'])
    snapshot.mockClear()
    act(() => root.update(React.createElement(Panel)))
    expect(snapshot).not.toHaveBeenCalled()
    act(() => root.unmount())
    engine.destroy()
  })

  it('observes a source mutation between render and subscription', () => {
    const engine = makeEngine()
    const original = engine.on.bind(engine)
    vi.spyOn(engine, 'on').mockImplementationOnce((type, listener) => {
      engine.store.addNode({ id: 'between', data: 1 })
      return original(type, listener)
    })
    function Panel() {
      return React.createElement(
        'output',
        null,
        useGraphSelector(engine, (snapshot) => snapshot?.nodes.length ?? 0)
      )
    }
    let root!: ReactTestRenderer
    act(() => {
      root = create(React.createElement(Panel))
    })
    expect(root.root.findByType('output').children).toEqual(['2'])
    act(() => root.unmount())
    engine.destroy()
  })

  it('separates equal-version engines, selector changes, null and observed destruction', () => {
    const first = makeEngine('first'),
      second = makeEngine('second')
    expect(first.snapshot().version).toBe(second.snapshot().version)
    function Panel({
      engine,
      prefix = ''
    }: {
      engine: Engine | null
      prefix?: string
    }) {
      return React.createElement(
        'output',
        null,
        useGraphSelector(
          engine,
          (snapshot) => prefix + (snapshot?.nodes[0]?.id ?? 'none')
        )
      )
    }
    let root!: ReactTestRenderer
    act(() => {
      root = create(React.createElement(Panel, { engine: first }))
    })
    act(() => root.update(React.createElement(Panel, { engine: second })))
    expect(root.root.findByType('output').children).toEqual(['second'])
    act(() =>
      root.update(
        React.createElement(Panel, { engine: second, prefix: 'new:' })
      )
    )
    expect(root.root.findByType('output').children).toEqual(['new:second'])
    act(() => second.destroy())
    expect(root.root.findByType('output').children).toEqual(['new:none'])
    act(() => root.update(React.createElement(Panel, { engine: null })))
    expect(root.root.findByType('output').children).toEqual(['none'])
    act(() => root.unmount())
    first.destroy()
  })

  it('releases subscriptions and does not evaluate selectors after unmount', () => {
    const engine = makeEngine()
    const select = vi.fn(
      (snapshot: ReturnType<Engine['snapshot']> | null) =>
        snapshot?.version ?? -1
    )
    const offGraph = vi.fn(),
      offDestroy = vi.fn()
    const originalOn = engine.on.bind(engine),
      originalLifecycle = engine.onLifecycle.bind(engine)
    vi.spyOn(engine, 'on').mockImplementation((type, handler) => {
      const off = originalOn(type, handler)
      return () => {
        offGraph()
        off()
      }
    })
    vi.spyOn(engine, 'onLifecycle').mockImplementation((type, handler) => {
      const off = originalLifecycle(type, handler)
      return () => {
        offDestroy()
        off()
      }
    })
    function Panel() {
      useGraphSelector(engine, select)
      return null
    }
    let root!: ReactTestRenderer
    act(() => {
      root = create(React.createElement(Panel))
    })
    act(() => root.unmount())
    expect(offGraph).toHaveBeenCalledTimes(1)
    expect(offDestroy).toHaveBeenCalledTimes(1)
    const count = select.mock.calls.length
    engine.store.addNode({ id: 'after', data: 1 })
    expect(select).toHaveBeenCalledTimes(count)
    engine.destroy()
  })

  it('uses the pure server snapshot without creating subscriptions', () => {
    const engine = makeEngine()
    const on = vi.spyOn(engine, 'on')
    function Panel() {
      return React.createElement(
        'output',
        null,
        useGraphSelector(engine, (snapshot) => snapshot?.nodes.length ?? 0)
      )
    }
    expect(renderToString(React.createElement(Panel))).toContain('>1</output>')
    expect(on).not.toHaveBeenCalled()
    engine.destroy()
  })
})

describe('React scoped extensions', () => {
  it('rejects invalid explicitly supplied options before any factory runs', () => {
    const factory = vi.fn()
    function InvalidBinding() {
      useGraphExtension(null, factory, { enabled: null as unknown as boolean })
      return null
    }
    function InvalidSelector() {
      useGraphSelector(null, () => 0, { isEqual: null as never })
      return null
    }
    expect(() => renderToString(React.createElement(InvalidBinding))).toThrow(
      TypeError
    )
    expect(() => renderToString(React.createElement(InvalidSelector))).toThrow(
      TypeError
    )
    expect(factory).not.toHaveBeenCalled()
  })
  it('toggles one installed extension and disposes on owner/factory replacement', () => {
    const first = makeEngine(),
      second = makeEngine()
    let active = 0,
      factoryCalls = 0,
      activations = 0,
      disposals = 0
    const signals: AbortSignal[] = []
    const factory = (): GraphExtension => {
      factoryCalls++
      return {
        id: 'counter',
        category: 'behavior',
        activate(context) {
          signals.push(context.signal)
          active++
          activations++
          return () => {
            active--
          }
        },
        dispose() {
          disposals++
        }
      }
    }
    function Binding({
      engine,
      enabled = true,
      make = factory
    }: {
      engine: Engine | null
      enabled?: boolean
      make?: () => GraphExtension
    }) {
      useGraphExtension(engine, make, { enabled })
      return null
    }
    let root!: ReactTestRenderer
    act(() => {
      root = create(React.createElement(Binding, { engine: null }))
    })
    expect(factoryCalls).toBe(0)
    act(() => root.update(React.createElement(Binding, { engine: first })))
    expect([factoryCalls, active, activations]).toEqual([1, 1, 1])
    act(() =>
      root.update(
        React.createElement(Binding, { engine: first, enabled: false })
      )
    )
    expect([factoryCalls, active, disposals]).toEqual([1, 0, 0])
    expect(signals[0].aborted).toBe(true)
    act(() =>
      root.update(
        React.createElement(Binding, { engine: first, enabled: true })
      )
    )
    expect([factoryCalls, active, activations]).toEqual([1, 1, 2])
    act(() => root.update(React.createElement(Binding, { engine: second })))
    expect([factoryCalls, active, disposals]).toEqual([2, 1, 1])
    const replacement = () => factory()
    act(() =>
      root.update(
        React.createElement(Binding, { engine: second, make: replacement })
      )
    )
    expect([factoryCalls, active, disposals]).toEqual([3, 1, 2])
    act(() => root.unmount())
    expect([active, disposals]).toEqual([0, 3])
    first.destroy()
    second.destroy()
  })

  it('creates fresh instances on remount and disposes on external destruction', () => {
    const engine = makeEngine()
    const instances: object[] = [],
      disposed = vi.fn(),
      cleanup = vi.fn()
    const factory = () => {
      const extension: GraphExtension = {
        id: 'fresh',
        category: 'plugin',
        activate: () => cleanup,
        dispose: disposed
      }
      instances.push(extension)
      return extension
    }
    function Binding() {
      useGraphExtension(engine, factory)
      return null
    }
    let root!: ReactTestRenderer
    act(() => {
      root = create(React.createElement(Binding))
    })
    act(() => root.unmount())
    act(() => {
      root = create(React.createElement(Binding))
    })
    expect(instances).toHaveLength(2)
    expect(instances[0]).not.toBe(instances[1])
    expect(disposed).toHaveBeenCalledTimes(1)
    act(() => engine.destroy())
    expect(disposed).toHaveBeenCalledTimes(2)
    expect(cleanup).toHaveBeenCalledTimes(2)
    act(() => root.unmount())
    expect(disposed).toHaveBeenCalledTimes(2)
  })

  it('does not invoke extension factories during server rendering', () => {
    const engine = makeEngine(),
      factory = vi.fn()
    function Binding() {
      useGraphExtension(engine, factory)
      return React.createElement('p', null, 'server')
    }
    expect(renderToString(React.createElement(Binding))).toBe('<p>server</p>')
    expect(factory).not.toHaveBeenCalled()
    engine.destroy()
  })
})

// React shows a hidden Activity again by running the effects of children
// first. They still hold the engine that Graph destroyed on hiding.
describe('React bindings on an engine that is already destroyed', () => {
  it('selects null and installs nothing', () => {
    const engine = makeEngine()
    const factory = vi.fn((): GraphExtension => ({
      id: 'late',
      install: () => () => {}
    }))
    const select = (snapshot: ReturnType<Engine['snapshot']> | null) =>
      snapshot?.nodes.length ?? 'none'
    function Panel() {
      const count = useGraphSelector(engine, select)
      useGraphExtension(engine, factory)
      // Layout effects run before the hooks above subscribe.
      React.useLayoutEffect(() => engine.destroy(), [])
      return React.createElement('output', null, count)
    }
    let root!: ReactTestRenderer
    act(() => {
      root = create(React.createElement(Panel))
    })
    expect(root.root.findByType('output').children).toEqual(['none'])
    expect(factory).not.toHaveBeenCalled()
    act(() => root.unmount())
  })

  it('hides the controls until the view has a new engine', () => {
    let engine: Engine | null = makeEngine()
    const view = { getEngine: () => engine } as unknown as GraphRef
    function Panel() {
      React.useLayoutEffect(() => {
        engine?.destroy()
        engine = null
      }, [])
      return React.createElement(GraphControls, { view })
    }
    let root!: ReactTestRenderer
    act(() => {
      root = create(React.createElement(Panel))
    })
    expect(root.root.findAllByType('button')).toHaveLength(0)
    act(() => root.unmount())
  })
})

it('marks the package as client code for React Server Components', () => {
  const source = readFileSync(
    new URL('../packages/react/src/index.ts', import.meta.url),
    'utf8'
  )
  const [first] = ts.createSourceFile(
    'index.ts',
    source,
    ts.ScriptTarget.ES2022,
    true
  ).statements
  expect(first?.getText()).toBe("'use client'")
})
