/**
 * The parts of `@graphspotlight/layouts` that every graph needs at startup.
 *
 * The engine and the framework bindings import these here instead of from the
 * root entry. esbuild and the Angular CLI put every module that the first chunk
 * can reach into that chunk, so an import of the root entry would also pull in
 * the force layout and the obstacle router, which load on demand. Keep this
 * file free of imports that lead to them. Everything here is also exported from
 * the root entry.
 *
 * @packageDocumentation
 * @internal
 */
export { createLayoutAbortError, isLayoutAbortError } from './abort-error.js'
export { freezeLayoutGeometrySnapshot } from './geometry.js'
export { createIncrementalLayout } from './incremental.js'
export {
  createLocalInsertionLayout,
  DEFAULT_LOCAL_INSERTION_LIMITS,
  LocalInsertionFailure
} from './local-insertion.js'
export { resolveObstacleRouterOptions } from './obstacle-router-options.js'
export { layoutsPackageName } from './package-info.js'
export { validateSimulationFrame } from './simulation.js'
export { isSameLayoutConfiguration } from './types.js'
