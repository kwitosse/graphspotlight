/**
 * Force layout on the GPU that falls back to the CPU.
 *
 * @packageDocumentation
 * @experimental
 */
/** @internal */
export const layoutWebGLPackageName = '@graphspotlight/layout-webgl'

export {
  DEFAULT_WEBGL_FORCE_MAX_NODES,
  WebGLForceLayout,
  createWebGLForceLayout,
  packForceInput
} from './webgl-force.js'
export type {
  WebGLForceBackend,
  WebGLForceFallbackReason,
  WebGLForceLayoutOptions,
  WebGLForceReport,
  WebGLForceTimings
} from './webgl-force.js'
