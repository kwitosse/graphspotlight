import { expect, it } from 'vitest'
import * as layouts from '@graphspotlight/layouts'
import {
  createIncrementalLayout,
  createLocalInsertionLayout,
  DEFAULT_LOCAL_INSERTION_LIMITS,
  freezeLayoutGeometrySnapshot,
  isSameLayoutConfiguration,
  layoutsPackageName,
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
  expect(layoutsPackageName).toBe(layouts.layoutsPackageName)
  expect(resolveObstacleRouterOptions).toBe(
    layouts.resolveObstacleRouterOptions
  )
  expect(validateSimulationFrame).toBe(layouts.validateSimulationFrame)
  expect(LocalInsertionFailure).toBe(layouts.LocalInsertionFailure)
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
})
