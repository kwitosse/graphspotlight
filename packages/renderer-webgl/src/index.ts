/**
 * WebGL2 renderer that falls back to Canvas.
 *
 * @packageDocumentation
 * @experimental
 */

export {
  WebGLGraphRenderer,
  createGraphRenderer,
  isWebGL2Available
} from './webgl-renderer.js'
export type {
  CreateGraphRendererOptions,
  GraphRendererBackend,
  GraphRendererPreference,
  WebGLFallbackReason,
  WebGLFrameReport,
  WebGLGraphRendererOptions
} from './webgl-renderer.js'
export { WEBGL_RENDERER_CAPABILITIES } from './capabilities.js'
export type { WebGLCapability, WebGLCapabilitySupport } from './capabilities.js'
export { detectUnsupportedFeatures } from './scene.js'
export type { WebGLUnsupportedFeature } from './scene.js'
