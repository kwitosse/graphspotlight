import {
  CanvasGraphRenderer,
  type CanvasGraphRendererOptions,
  type GraphRenderFrame,
  type RenderSnapshot
} from '@graphspotlight/renderer'

import { darkSnapshot } from './demo-paint.js'
import { colorMode, watchColorMode } from './product-appearance.js'
import './demo-shell.css'

/**
 * Canvas renderer for pages in the shared demo shell. The engine keeps the
 * example's light theme, selection, camera and layout; in dark mode the
 * renderer paints a dark copy of each snapshot and repaints when the site
 * appearance changes. Pages without the appearance opt-in stay light.
 */
export class DemoShellRenderer<
  NodeData = unknown,
  EdgeData = unknown
> extends CanvasGraphRenderer<NodeData, EdgeData> {
  private source: RenderSnapshot<NodeData, EdgeData> | null = null
  private painted: RenderSnapshot<NodeData, EdgeData> | null = null
  private stopWatching: (() => void) | null = null

  constructor(
    options: CanvasGraphRendererOptions<NodeData, EdgeData> = {},
    private readonly paintDark: (
      snapshot: RenderSnapshot<NodeData, EdgeData>
    ) => RenderSnapshot<NodeData, EdgeData> = darkSnapshot
  ) {
    super(options)
  }

  override mount(container: HTMLElement): void {
    super.mount(container)
    const root = container.ownerDocument.documentElement
    this.stopWatching?.()
    // Label metrics do not depend on color; invalidating them is the public
    // way to ask the engine for one repaint of the current snapshot.
    this.stopWatching = watchColorMode(root, () => this.invalidateLabels())
  }

  override unmount(): void {
    this.stopWatching?.()
    this.stopWatching = null
    this.source = null
    this.painted = null
    super.unmount()
  }

  override render(
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    frame?: GraphRenderFrame
  ): void {
    // A renderer-internal repaint passes back the painted copy; always derive
    // from the engine's snapshot so dark paint is never applied twice.
    const source =
      snapshot === this.painted && this.source ? this.source : snapshot
    this.source = source
    const root = globalThis.document?.documentElement
    this.painted =
      root !== undefined && colorMode(root) === 'dark'
        ? this.paintDark(source)
        : source
    super.render(this.painted, frame)
  }
}

/** Select an explicit pair for Canvas layers with their own visual meaning. */
export function demoPaint(light: string, dark: string): string {
  const root = globalThis.document?.documentElement
  return root && colorMode(root) === 'dark' ? dark : light
}

/** `rendererFactory` for `@graphspotlight/react` pages in the demo shell. */
export function createDemoShellRenderer<
  NodeData = unknown,
  EdgeData = unknown
>(): DemoShellRenderer<NodeData, EdgeData> {
  return new DemoShellRenderer<NodeData, EdgeData>()
}
