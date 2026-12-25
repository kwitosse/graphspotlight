/**
 * Force layout on the GPU that falls back to the CPU.
 *
 * @packageDocumentation
 * @experimental
 */

export {
  DEFAULT_WEBGL_FORCE_MAX_NODES,
  WebGLForceLayout,
  createWebGLForceLayout
} from './webgl-force.js'
export type {
  WebGLForceBackend,
  WebGLForceFallbackReason,
  WebGLForceLayoutOptions,
  WebGLForceReport,
  WebGLForceTimings
} from './webgl-force.js'
