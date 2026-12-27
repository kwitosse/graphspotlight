import { describe, expect, it } from 'vitest'
import {
  createGraphEngine,
  type GraphNodeMeasurement
} from '@graphspotlight/engine'
import type {
  NodeLabelFit,
  RenderLabel,
  ResolvedNodeStyle
} from '@graphspotlight/renderer'

// Runs with estimated widths in Node and with real fonts in the browser. The
// exact numbers are in fit-label.test.ts.
describe('sizes from labels', () => {
  it('lists the size of each node that fits its text', () => {
    const fit: NodeLabelFit = {
      padding: { x: 10, y: 6 },
      maxWidth: 120,
      maxLines: 2,
      minWidth: 60,
      minHeight: 30
    }
    const fitLabel: ResolvedNodeStyle['fitLabel'] = fit
    let labels: readonly RenderLabel[] = []
    const engine = createGraphEngine({
      renderer: {
        mount() {},
        unmount() {},
        resize() {},
        pick: () => null,
        render(snapshot) {
          labels = snapshot.labels
        }
      },
      theme: { node: { shape: 'rounded-rect', fitLabel } },
      graph: {
        nodes: [
          { id: 'short', label: 'B', position: { x: 0, y: 0 } },
          {
            id: 'long',
            label: 'General ledger of the holding company',
            position: { x: 300, y: 0 }
          },
          { id: 'nameless', position: { x: 600, y: 0 } }
        ]
      }
    })
    const sizes: readonly GraphNodeMeasurement[] = engine.getNodeSizes()
    expect(sizes.map(({ id }) => id)).toEqual(['short', 'long'])
    const [short, long] = sizes
    expect(short).toEqual({ id: 'short', width: 60, height: 30 })
    expect(long.width).toBeGreaterThan(60)
    expect(long.width).toBeLessThanOrEqual(142)
    expect(long.height).toBeGreaterThan(30)

    engine.mount(
      typeof document === 'undefined'
        ? ({} as HTMLElement)
        : document.createElement('div')
    )
    engine.render()
    expect(labels.map((label) => label.scalesWithZoom)).toEqual([true, true])
    engine.destroy()
  })
})
