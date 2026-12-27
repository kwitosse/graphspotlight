/**
 * The parts of the Canvas renderer that only graphs with crossing jumps, edge
 * flow or style transitions need. `OnDemandCanvasGraphRenderer` loads this file
 * on first use, so import only its type elsewhere.
 */
export {
  edgeCrossingContains,
  normalizeEdgeCrossingOptions,
  resolveEdgeCrossings
} from './edge-crossings.js'
export { EdgeFlowRuntime } from './edge-flow.js'
export {
  scopedStyleTransitionReport,
  StyleTransitionRuntime
} from './style-transitions.js'
