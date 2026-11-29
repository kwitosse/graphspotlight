import { productPaint } from './product-paint.js'
import {
  CanvasGraphRenderer,
  type RenderSnapshot,
  type GraphRenderFrame
} from '@graphspotlight/renderer'

// Public paint adapter: super.render retains this snapshot for repaint/export.
// The engine/source snapshot remains untouched and the engine is never replaced.
export class ProductRenderer extends CanvasGraphRenderer {
  override render(snapshot: RenderSnapshot, frame?: GraphRenderFrame): void {
    super.render(
      {
        ...snapshot,
        theme: {
          ...snapshot.theme,
          backgroundColor: productPaint().page
        }
      },
      frame
    )
  }
}
