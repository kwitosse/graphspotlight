import { describe, expect, it, vi } from 'vitest'
import {
  captureSavedView,
  createGraphEngine,
  createSavedViewHistory,
  parseSavedView,
  restoreSavedView,
  SavedViewRestoreError,
  type SavedViewPresentationCodec,
  type SavedViewPresentationTransaction
} from '@graphspotlight/engine'

const create = () =>
  createGraphEngine({
    graph: {
      nodes: [
        { id: 0, position: { x: 1, y: 2 } },
        { id: '', position: { x: 3, y: 4 } }
      ],
      edges: [{ id: 0, source: 0, target: '' }]
    }
  })
function codec(overrides: Partial<SavedViewPresentationTransaction> = {}) {
  const transaction = {
    begin: vi.fn(),
    apply: vi.fn(() => ({ admitted: true })),
    dispose: vi.fn(),
    ...overrides
  }
  const value: SavedViewPresentationCodec = {
    id: 'host',
    capture: () => ({ camera: 4 }),
    prepare: vi.fn(() => transaction)
  }
  return { value, transaction }
}

describe('provider-neutral presentation through existing SavedView', () => {
  it('does not adopt a foreign equal-valued viewport returned after own publication callbacks', () => {
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 0, position: { x: 1, y: 2 } }] },
      renderer: {
        mount() {},
        unmount() {},
        resize() {},
        render() {},
        pick: () => null
      },
      resizeObserverFactory: null,
      renderScheduler: { schedule: () => 0, cancel() {} }
    })
    engine.mount({ clientWidth: 600, clientHeight: 400 } as HTMLElement)
    engine.render()
    const { value, transaction } = codec()
    const state = captureSavedView(engine)
    engine.setViewport({ center: { x: 20, y: 30 } })
    engine.render()
    let foreign: ReturnType<typeof engine.getViewport> | undefined
    const off = engine.onLifecycle('render:scheduled', (event) => {
      if (event.reason === 'viewport' && foreign === undefined) {
        const camera = engine.getViewport()
        foreign = engine.setViewport({
          center: { ...camera.center },
          zoom: camera.zoom
        })
      } else engine.render()
    })
    let failure: unknown
    try {
      restoreSavedView(engine, state, { presentationCodec: value })
    } catch (error) {
      failure = error
    }
    off()
    expect(foreign).toBeDefined()
    expect(engine.getViewport()).toBe(foreign)
    engine.destroy()
    expect(failure).toBeInstanceOf(SavedViewRestoreError)
    expect(transaction.apply).not.toHaveBeenCalled()
    expect(transaction.dispose).toHaveBeenCalledOnce()
  })
  it('copies arrays by numeric indices regardless of proxy ownKeys order', () => {
    const engine = create()
    const state = captureSavedView(engine)
    const values = new Proxy(['first', 'second'], {
      ownKeys: () => ['1', '0', 'length']
    })
    const result = parseSavedView({
      ...state,
      presentation: { codecId: 'host', config: values }
    })
    expect(result.presentation?.config).toEqual(['first', 'second'])
    engine.destroy()
  })
  it('does not let a rejected nested request invalidate pure preparation', () => {
    const engine = create()
    const { value, transaction } = codec()
    const state = captureSavedView(engine)
    value.prepare = () => {
      expect(() => restoreSavedView(engine, { version: 99 })).toThrow(/version/)
      return transaction
    }
    expect(
      restoreSavedView(engine, state, { presentationCodec: value })
        .appliedPhases
    ).toContain('presentation')
    expect(transaction.begin).toHaveBeenCalledOnce()
    expect(transaction.apply).toHaveBeenCalledOnce()
    expect(transaction.dispose).toHaveBeenCalledOnce()
    engine.destroy()
  })

  it('lets a valid reentrant restore win over an older pure preparation', () => {
    const engine = create()
    const { value, transaction } = codec()
    const state = captureSavedView(engine)
    value.prepare = () => {
      restoreSavedView(engine, state)
      return transaction
    }
    expect(() =>
      restoreSavedView(engine, state, { presentationCodec: value })
    ).toThrow(SavedViewRestoreError)
    expect(transaction.begin).not.toHaveBeenCalled()
    expect(transaction.dispose).toHaveBeenCalledOnce()
    engine.destroy()
  })
  it('keeps actual method receivers and captured transaction methods', () => {
    const engine = create()
    const called: string[] = []
    class Host implements SavedViewPresentationCodec {
      readonly id = 'host'
      marker = 12
      capture() {
        return { value: this.marker }
      }
      prepare() {
        expect(this.marker).toBe(12)
        const transaction = {
          marker: 34,
          begin() {
            expect(this.marker).toBe(34)
            this.apply = () => {
              throw new Error('late replacement')
            }
          },
          apply() {
            called.push(String(this.marker))
            return null
          },
          dispose() {
            called.push(`dispose:${this.marker}`)
          }
        }
        return transaction
      }
    }
    const value = new Host()
    const state = captureSavedView(engine, { presentationCodec: value })
    restoreSavedView(engine, state, { presentationCodec: value })
    expect(called).toEqual(['34', 'dispose:34'])
    engine.destroy()
  })

  it('cleans invalid prepared handles without reading accessor methods', () => {
    const engine = create()
    const getter = vi.fn(() => () => null),
      dispose = vi.fn()
    const value: SavedViewPresentationCodec = {
      id: 'host',
      capture: () => null,
      prepare() {
        return {
          begin() {},
          get apply() {
            return getter()
          },
          dispose
        }
      }
    }
    expect(() =>
      restoreSavedView(engine, captureSavedView(engine), {
        presentationCodec: value
      })
    ).toThrow(/presentation|restore/)
    expect(getter).not.toHaveBeenCalled()
    expect(dispose).toHaveBeenCalledOnce()
    engine.destroy()
  })

  it('accepts bounded scalar data and rejects byte growth independently of string units', () => {
    const engine = create()
    const state = captureSavedView(engine)
    const bounded = Array(128).fill(0)
    expect(
      parseSavedView({
        ...state,
        presentation: { codecId: 'host', config: bounded }
      }).presentation?.config
    ).toEqual(bounded)
    expect(() =>
      parseSavedView({
        ...state,
        presentation: { codecId: 'host', config: '\u0000'.repeat(2000) }
      })
    ).toThrow(/presentation/)
    engine.destroy()
  })

  it('does not overwrite a foreign camera published during its positions phase', () => {
    const engine = create()
    const { value, transaction } = codec()
    const state = captureSavedView(engine, { presentationCodec: value })
    engine.store.updateNodePosition(0, { x: 8, y: 9 })
    const off = engine.on('graph:changed', () =>
      engine.setViewport({ center: { x: 55, y: 66 } })
    )
    expect(() =>
      restoreSavedView(engine, state, { presentationCodec: value })
    ).toThrow(SavedViewRestoreError)
    expect(engine.getViewport().center).toEqual({ x: 55, y: 66 })
    expect(transaction.apply).not.toHaveBeenCalled()
    expect(transaction.dispose).toHaveBeenCalledOnce()
    off()
    engine.destroy()
  })
  it('roundtrips owned frozen data and uses one history for presentation and topology', () => {
    const engine = create()
    let camera = 4
    let enabled = true
    const value: SavedViewPresentationCodec = {
      id: 'host',
      capture() {
        return enabled ? { camera } : null
      },
      prepare(config) {
        return {
          begin() {
            engine.cancelPositionWork()
          },
          apply() {
            enabled = config !== null
            if (config !== null) camera = (config as { camera: number }).camera
            return { enabled }
          },
          dispose() {}
        }
      }
    }
    const history = createSavedViewHistory(engine, { presentationCodec: value })
    const first = history.record()
    expect(first.presentation?.config).toEqual({ camera: 4 })
    expect(Object.isFrozen(first.presentation?.config)).toBe(true)
    expect(parseSavedView(JSON.stringify(first))).toEqual(first)
    camera = 8
    history.record()
    expect(history.back()?.presentationReport).toEqual({ enabled: true })
    expect(camera).toBe(4)
    expect(history.forward()?.state.presentation?.config).toEqual({ camera: 8 })
    enabled = false
    history.bookmark('topology')
    camera = 9
    enabled = true
    history.restoreBookmark('topology')
    expect(enabled).toBe(false)
    expect(camera).toBe(9)
    expect(engine.snapshot().version).toBe(1)
    engine.destroy()
  })

  it('keeps complete legacy strings unrestricted by the new slot budget', () => {
    const engine = create()
    const state = captureSavedView(engine)
    const legacy = {
      ...state,
      sourcePositions: [{ id: 'x'.repeat(20000), position: null }]
    }
    expect(
      parseSavedView(JSON.stringify(legacy)).sourcePositions[0].id
    ).toHaveLength(20000)
    expect(Object.hasOwn(state, 'presentation')).toBe(false)
    engine.destroy()
  })

  it('rejects accessors and toJSON before invoking caller code', () => {
    const engine = create()
    const state = captureSavedView(engine)
    const getter = vi.fn(() => 1)
    const config = Object.defineProperty({}, 'secret', {
      get: getter,
      enumerable: true
    })
    const toJSON = vi.fn(() => ({}))
    for (const invalid of [config, { toJSON }]) {
      expect(() =>
        parseSavedView({
          ...state,
          presentation: { codecId: 'host', config: invalid }
        })
      ).toThrow(/presentation/)
    }
    expect(getter).not.toHaveBeenCalled()
    expect(toJSON).not.toHaveBeenCalled()
    engine.destroy()
  })

  it('bounds and validates the entire new subtree before codec callbacks', () => {
    const engine = create()
    const state = captureSavedView(engine)
    const { value } = codec()
    const cyclic: Record<string, unknown> = {}
    cyclic.self = cyclic
    const sparse = new Array(1)
    const values = [
      NaN,
      Infinity,
      undefined,
      cyclic,
      sparse,
      new Date(),
      Object.create({ inherited: true }),
      { [Symbol('hidden')]: 1 },
      'x'.repeat(4097),
      Array(129).fill(null)
    ]
    for (const config of values) {
      expect(() =>
        restoreSavedView(
          engine,
          { ...state, presentation: { codecId: 'host', config } },
          { presentationCodec: value }
        )
      ).toThrow(/presentation/)
    }
    expect(value.prepare).not.toHaveBeenCalled()
    expect(engine.snapshot().version).toBe(1)
    engine.destroy()
  })

  it('rejects unknown codecs without mutation and passes immutable candidate provenance', () => {
    const engine = create()
    const { value } = codec()
    const state = captureSavedView(engine, { presentationCodec: value })
    expect(() => restoreSavedView(engine, state)).toThrow(
      /unknown presentation codec/
    )
    restoreSavedView(engine, state, { presentationCodec: value })
    const [, context] = vi.mocked(value.prepare).mock.calls[0]
    expect(context.source.nodes.map((node) => node.id)).toEqual([0, ''])
    expect(
      context.view.provenance.nodes.every((node) => node.kind === 'source')
    ).toBe(true)
    expect(Object.isFrozen(context.source)).toBe(true)
    expect(Object.isFrozen(context.source.nodes)).toBe(true)
    engine.destroy()
  })

  it('disposes a prepared transaction when its callback publishes foreign source data', () => {
    const engine = create()
    const { value, transaction } = codec()
    const state = captureSavedView(engine, { presentationCodec: value })
    value.prepare = () => {
      engine.store.updateNodePosition(0, { x: 99, y: 100 })
      return transaction
    }
    expect(() =>
      restoreSavedView(engine, state, { presentationCodec: value })
    ).toThrow(SavedViewRestoreError)
    expect(transaction.begin).not.toHaveBeenCalled()
    expect(transaction.dispose).toHaveBeenCalledOnce()
    expect(engine.store.getNode(0)?.position).toEqual({ x: 99, y: 100 })
    engine.destroy()
  })

  it('keeps actual publications when apply fails and reports the presentation phase', () => {
    const engine = create()
    const error = new Error('host rejected camera')
    const { value, transaction } = codec({
      apply() {
        throw error
      }
    })
    const state = captureSavedView(engine, { presentationCodec: value })
    engine.store.updateNodePosition(0, { x: 99, y: 100 })
    try {
      restoreSavedView(engine, state, { presentationCodec: value })
      throw Error('expected failure')
    } catch (failure) {
      expect(failure).toBeInstanceOf(SavedViewRestoreError)
      expect((failure as SavedViewRestoreError).phase).toBe('presentation')
      expect((failure as SavedViewRestoreError).appliedPhases).toContain(
        'camera'
      )
      expect((failure as Error).cause).toBe(error)
    }
    expect(engine.store.getNode(0)?.position).toEqual({ x: 1, y: 2 })
    expect(transaction.dispose).toHaveBeenCalledOnce()
    engine.destroy()
  })

  it('rejects a superseded identical restore and does not advance history', () => {
    const engine = create()
    const legacy = captureSavedView(engine)
    const { value, transaction } = codec({
      apply() {
        restoreSavedView(engine, legacy)
        return null
      }
    })
    const history = createSavedViewHistory(engine, { presentationCodec: value })
    history.record()
    const cursor = history.getState().cursor
    expect(() => history.restore(legacy)).toThrow(SavedViewRestoreError)
    expect(history.getState().cursor).toBe(cursor)
    expect(transaction.dispose).toHaveBeenCalledOnce()
    engine.destroy()
  })

  it('preserves primary and cleanup failures without claiming rollback', () => {
    const engine = create()
    const primary = new Error('apply'),
      cleanup = new Error('dispose')
    const { value } = codec({
      apply() {
        throw primary
      },
      dispose() {
        throw cleanup
      }
    })
    const state = captureSavedView(engine)
    try {
      restoreSavedView(engine, state, { presentationCodec: value })
      throw Error('expected failure')
    } catch (failure) {
      const cause = (failure as Error).cause as AggregateError
      expect(cause.errors[0].cause).toBe(primary)
      expect(cause.errors[1]).toBe(cleanup)
    }
    engine.destroy()
  })
})
