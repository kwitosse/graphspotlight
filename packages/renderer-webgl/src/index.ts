/**
 * WebGL2 renderer that falls back to Canvas.
 *
 * @packageDocumentation
 * @experimental
 */
import { corePackageName, type PackageInfo } from '@graphspotlight/core'
import { rendererPackageName } from '@graphspotlight/renderer'

/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const rendererWebGLPackageName = '@graphspotlight/renderer-webgl'

/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const rendererWebGLPackageInfo: PackageInfo = {
  name: rendererWebGLPackageName,
  area: 'renderer'
}

/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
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
  /** @deprecated Internal to the WebGL renderer, without a replacement. */
  buildWebGLScene,
  detectUnsupportedFeatures,
  /** @deprecated Internal to the WebGL renderer, without a replacement. */
  EDGE_VERTEX_FLOATS,
  /** @deprecated Internal to the WebGL renderer, without a replacement. */
  NODE_INSTANCE_FLOATS
} from './scene.js'
export type { WebGLSceneBuffers, WebGLUnsupportedFeature } from './scene.js'
export {
  /** @deprecated Internal to the WebGL renderer, without a replacement. */
  createColorResolver /** @deprecated Internal to the WebGL renderer, without a replacement. */,
  parseSerializedColor
} from './color.js'
export type { ColorResolver, RgbaColor } from './color.js'
