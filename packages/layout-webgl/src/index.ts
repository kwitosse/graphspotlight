/**
 * Force layout on the GPU that falls back to the CPU.
 *
 * @packageDocumentation
 * @experimental
 */
/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const layoutWebGLPackageName = '@graphspotlight/layout-webgl'

export {
  DEFAULT_WEBGL_FORCE_MAX_NODES,
  WebGLForceLayout,
  createWebGLForceLayout,
  /** @deprecated Internal to the WebGL layout, without a replacement. */
  packForceInput
} from './webgl-force.js'
export type {
  WebGLForceBackend,
  WebGLForceFallbackReason,
  WebGLForceLayoutOptions,
  WebGLForceReport,
  WebGLForceTimings
} from './webgl-force.js'
