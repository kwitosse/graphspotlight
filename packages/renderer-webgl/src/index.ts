/**
 * WebGL2 renderer that falls back to Canvas.
 *
 * @packageDocumentation
 * @experimental
 */
import { corePackageName, type PackageInfo } from '@graphspotlight/core'
import { rendererPackageName } from '@graphspotlight/renderer'

/** @internal */
export const rendererWebGLPackageName = '@graphspotlight/renderer-webgl'

/** @internal */
export const rendererWebGLPackageInfo: PackageInfo = {
  name: rendererWebGLPackageName,
  area: 'renderer'
}

/** @internal */
export const rendererWebGLPackageDependencies = [
  corePackageName,
  rendererPackageName
] as const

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
export {
  buildWebGLScene,
  detectUnsupportedFeatures,
  EDGE_VERTEX_FLOATS,
  NODE_INSTANCE_FLOATS
} from './scene.js'
export type { WebGLSceneBuffers, WebGLUnsupportedFeature } from './scene.js'
export { createColorResolver, parseSerializedColor } from './color.js'
export type { ColorResolver, RgbaColor } from './color.js'
