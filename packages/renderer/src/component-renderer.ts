import { warnOnce } from './color-warning.js'
import type { GraphRenderer } from './contract.js'
import type { CanvasGraphRendererOptions } from './on-demand-canvas-renderer.js'
import { OnDemandCanvasGraphRenderer } from './on-demand-canvas-renderer.js'

/** What the components pass on to their own renderer. */
export type ComponentDrawing<N, E> = Pick<
  CanvasGraphRendererOptions<N, E>,
  'labels' | 'visuals'
>

/**
 * The renderer of a graph component: that of the app, or a Canvas renderer
 * that takes `labels` and `visuals` and follows their changes.
 */
export function createComponentRenderer<N, E>(
  factory: (() => GraphRenderer<N, E>) | undefined,
  drawing: ComponentDrawing<N, E>
): {
  readonly renderer: GraphRenderer<N, E>
  update(next: ComponentDrawing<N, E>): void
} {
  if (factory) {
    const warn = ({ labels, visuals }: ComponentDrawing<N, E>) => {
      if (labels || visuals)
        warnOnce(
          `ignores \`${visuals ? 'visuals' : 'labels'}\` next to ` +
            '`rendererFactory`. Pass it to the renderer that the factory creates.'
        )
    }
    warn(drawing)
    return { renderer: factory(), update: warn }
  }
  const renderer = new OnDemandCanvasGraphRenderer<N, E>(drawing)
  let { visuals } = drawing
  // Plain values, so an object written inline does not draw again each time.
  let labels = JSON.stringify(drawing.labels)
  return {
    renderer,
    update(next) {
      if (next.visuals !== visuals) {
        renderer.setVisuals(next.visuals ?? {})
        visuals = next.visuals
      }
      const nextLabels = JSON.stringify(next.labels)
      if (nextLabels !== labels) {
        renderer.setLabels(next.labels)
        labels = nextLabels
      }
    }
  }
}
