import { expect, it } from 'vitest'
import * as layouts from '@graphspotlight/layouts'
import {
  createIncrementalLayout,
  createLocalInsertionLayout,
  createLayoutAbortError,
  isLayoutAbortError,
  DEFAULT_LOCAL_INSERTION_LIMITS,
  freezeLayoutGeometrySnapshot,
  isSameLayoutConfiguration,
  LocalInsertionFailure,
  resolveObstacleRouterOptions,
  validateSimulationFrame
} from '@graphspotlight/layouts/runtime'

it('exports the same startup helpers as the root entry', () => {
  expect(createIncrementalLayout).toBe(layouts.createIncrementalLayout)
  expect(createLocalInsertionLayout).toBe(layouts.createLocalInsertionLayout)
  expect(freezeLayoutGeometrySnapshot).toBe(
    layouts.freezeLayoutGeometrySnapshot
  )
  expect(isSameLayoutConfiguration).toBe(layouts.isSameLayoutConfiguration)
  expect(validateSimulationFrame).toBe(layouts.validateSimulationFrame)
  expect(LocalInsertionFailure).toBe(layouts.LocalInsertionFailure)
  expect(createLayoutAbortError).toBe(layouts.createLayoutAbortError)
  expect(isLayoutAbortError).toBe(layouts.isLayoutAbortError)
})

it('fills in the options of the obstacle router', () => {
  expect(resolveObstacleRouterOptions({ laneSpacing: 3 }).laneSpacing).toBe(3)
  expect(resolveObstacleRouterOptions().maxVisited).toBeGreaterThan(0)
})

it('keeps the insertion limits and reports why an insertion failed', () => {
  expect(DEFAULT_LOCAL_INSERTION_LIMITS).toEqual({
    nodes: 2000,
    edges: 6000,
    movableNodes: 256,
    components: 256,
    candidatesPerComponent: 129,
    candidates: 1024,
    repairRounds: 8,
    pairChecks: 100000,
    stationaryPairChecks: 4096
  })
  const report = createLocalInsertionLayout({ addedNodeKeys: [] }).getReport()
  const failure = new LocalInsertionFailure(report)
  expect(failure.report).toBe(report)
  expect(failure.message).toBe('Local insertion unrun: unspecified.')
  // Only a stopped insertion has a stop reason.
  expect(failure.reason).toBeUndefined()
  expect(isLayoutAbortError(failure)).toBe(false)
})
