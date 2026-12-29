/**
 * Helpers that the engine shares with the layouts. They can change in any
 * release and are not part of the public API. They lead to the obstacle router,
 * so import them only from code that loads on demand.
 *
 * @packageDocumentation
 * @internal
 */
export { isRightAngledPicture, rerouteEdges } from './reroute.js'
