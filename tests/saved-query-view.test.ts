import { describe, expect, it, vi } from 'vitest'
import {
  createGraphEngine,
  captureSavedView,
  restoreSavedView
} from '@graphspotlight/engine'
import {
  validateGraphQuery,
  queryGraph,
  projectGraphQuery,
  type GraphQueryRecipe
} from '@graphspotlight/analytics'
import {
  captureSavedQueryView,
  parseSavedQueryView,
  restoreSavedQueryView
} from '../examples/shared/saved-query-view.js'
const recipe: GraphQueryRecipe = {
  version: 1,
  scope: 'source',
  where: { kind: 'attribute', field: 'team', op: 'eq', value: 'Platform' },
  hops: null
}
const create = () =>
  createGraphEngine({
    graph: {
      nodes: [
        { id: 7, position: { x: 0, y: 0 }, attributes: { team: 'Platform' } }
      ],
      edges: []
    }
  })
describe('full saved query/view envelope over existing SavedView', () => {
  it('keeps repeated public engine source reads fresh and detects a real source mutation', () => {
    const engine = create(),
      visible = engine.viewSnapshot()
    const result = queryGraph(engine.snapshot(), visible, recipe)
    expect(engine.snapshot()).not.toBe(result.source)
    expect(
      projectGraphQuery(result, engine.snapshot(), engine.viewSnapshot())
        .highlightedNodeIds
    ).toEqual([7])
    engine.loadGraph({ nodes: [{ id: 7, attributes: { team: 'Changed' } }] })
    expect(
      projectGraphQuery(result, engine.snapshot(), engine.viewSnapshot())
        .highlightedNodeIds
    ).toEqual([])
    engine.destroy()
  })
  it('restores immediately while query highlights are still active without mutating protected codec phases', () => {
    const engine = create()
    engine.setInteractionState({ highlightedNodeIds: [7] })
    const saved = captureSavedQueryView(engine, recipe),
      before = engine.getInteractionState()
    expect(saved.view.presentation).toEqual({
      codecId: 'example.graph-query-envelope.v1',
      config: { version: 1 }
    })
    let applied: GraphQueryRecipe | undefined
    const begin = vi.fn(() => {
      expect(engine.getInteractionState()).toBe(before)
    })
    restoreSavedQueryView(engine, JSON.stringify(saved), {
      begin,
      apply(next) {
        applied = next
        expect(engine.getInteractionState().highlightedNodeIds).toEqual([])
      }
    })
    expect(begin).toHaveBeenCalledOnce()
    expect(applied).toEqual(recipe)
    expect(engine.getInteractionState().highlightedNodeIds).toEqual([])
    engine.destroy()
  })
  it('saves and restores the complete maximal AST through the same envelope path', () => {
    const engine = create(),
      leaf = {
        kind: 'attribute',
        field: '\0'.repeat(128),
        op: 'eq',
        value: '\0'.repeat(256)
      }
    const maximal = validateGraphQuery({
      ...recipe,
      where: {
        kind: 'and',
        conditions: [
          ...Array.from({ length: 3 }, () => ({
            kind: 'or',
            conditions: Array.from({ length: 16 }, () => leaf)
          })),
          ...Array.from({ length: 12 }, () => leaf)
        ]
      }
    })
    const text = JSON.stringify(captureSavedQueryView(engine, maximal), null, 2)
    expect(text.length).toBeGreaterThan(65536)
    let applied: GraphQueryRecipe | undefined
    restoreSavedQueryView(engine, text, {
      apply(next) {
        applied = next
      }
    })
    expect(applied).toEqual(maximal)
    // Maximum logical depth is independent from SavedView's container depth.
    let where: unknown = leaf
    for (let i = 0; i < 7; i++) where = { kind: 'and', conditions: [where] }
    const deepest = validateGraphQuery({ ...recipe, where })
    restoreSavedQueryView(engine, captureSavedQueryView(engine, deepest), {
      apply(next) {
        applied = next
      }
    })
    expect(applied).toEqual(deepest)
    engine.destroy()
  })
  it('preflights envelope, query, marker and view before any restore or app publication', () => {
    const engine = create(),
      saved = captureSavedQueryView(engine, recipe),
      before = engine.getInteractionState(),
      begin = vi.fn(),
      apply = vi.fn()
    const accessor = { ...saved }
    Object.defineProperty(accessor, 'query', {
      get() {
        throw new Error('Executed getter')
      }
    })
    for (const input of [
      accessor,
      { ...saved, extra: true },
      { ...saved, version: 2 },
      { ...saved, query: { ...recipe, version: 2 } },
      { ...saved, view: { ...saved.view, camera: null } },
      {
        ...saved,
        view: {
          ...saved.view,
          presentation: {
            codecId: 'example.graph-query-envelope.v1',
            config: { version: 2 }
          }
        }
      }
    ]) {
      expect(() =>
        restoreSavedQueryView(engine, input, { begin, apply })
      ).toThrow()
      expect(engine.getInteractionState()).toBe(before)
    }
    expect(begin).not.toHaveBeenCalled()
    expect(apply).not.toHaveBeenCalled()
    expect(() => parseSavedQueryView(' '.repeat(2 * 1024 * 1024 + 1))).toThrow(
      TypeError
    )
    engine.destroy()
  })
  it('keeps the prior app recipe and does not requery after a later canonical restore failure or supersede', () => {
    const engine = create(),
      saved = captureSavedQueryView(engine, recipe),
      prior = { ...recipe, scope: 'visible' as const }
    let current: GraphQueryRecipe = prior,
      activeResult = true
    const fail = vi
      .spyOn(engine, 'setViewConfiguration')
      .mockImplementation(() => {
        throw new Error('Original configuration failure')
      })
    expect(() =>
      restoreSavedQueryView(engine, saved, {
        begin() {
          activeResult = false
        },
        apply(next) {
          current = next
        }
      })
    ).toThrow('Saved view restore failed')
    expect(current).toBe(prior)
    expect(activeResult).toBe(false)
    fail.mockRestore()
    const other = captureSavedView(engine)
    expect(() =>
      restoreSavedQueryView(engine, saved, {
        begin() {
          restoreSavedView(engine, other)
        },
        apply(next) {
          current = next
        }
      })
    ).toThrow('Saved view restore failed')
    expect(current).toBe(prior)
    engine.destroy()
  })
})
