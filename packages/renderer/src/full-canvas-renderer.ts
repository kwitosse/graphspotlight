import * as effects from './canvas-effects.js'
import {
  OnDemandCanvasGraphRenderer,
  type CanvasGraphRendererOptions
} from './on-demand-canvas-renderer.js'

/**
 * The Canvas renderer with export, edge flow, style transitions and crossings.
 * The renderer of the framework components has the same methods and passes an
 * `instanceof` check against this class.
 */
export class CanvasGraphRenderer<
  NodeData = unknown,
  EdgeData = unknown
> extends OnDemandCanvasGraphRenderer<NodeData, EdgeData> {
  constructor(options: CanvasGraphRendererOptions<NodeData, EdgeData> = {}) {
    super(options, effects)
  }

  /** @internal */
  static override [Symbol.hasInstance](this: unknown, value: unknown): boolean {
    const { prototype } =
      this === CanvasGraphRenderer
        ? OnDemandCanvasGraphRenderer
        : (this as typeof CanvasGraphRenderer)
    return Object.prototype.isPrototypeOf.call(prototype, value as object)
  }
}
