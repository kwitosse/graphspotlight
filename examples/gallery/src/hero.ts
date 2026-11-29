import {
  attachGraphCompanion,
  attachGraphInput,
  createGraphExploration
} from '@graphspotlight/interactions'
import { createGraphEngine } from '@graphspotlight/engine'
import { createCircularLayout } from '@graphspotlight/layouts'
import {
  GRAPHORA_STYLE_ATTRIBUTE,
  createViewport
} from '@graphspotlight/renderer'

import {
  paintProductStrokes,
  productPaint
} from '../../shared/product-paint.js'
import { ProductRenderer } from '../../shared/product-renderer.js'

export function mountHeroGraph(
  container: HTMLDivElement,
  companion: HTMLElement
) {
  const cleanups: (() => void)[] = []
  let disposed = false
  function dispose(): void {
    disposed = true
    for (const cleanup of cleanups.splice(0).reverse()) {
      try {
        cleanup()
      } catch {
        // Continue releasing other owners even if one cleanup fails.
      }
    }
  }

  try {
    const paint = productPaint()
    class GalleryRenderer extends ProductRenderer {
      override render(
        ...[snapshot, frame]: Parameters<ProductRenderer['render']>
      ) {
        super.render(paintProductStrokes(snapshot, paint), frame)
      }
    }
    const renderer = new GalleryRenderer()
    const engine = createGraphEngine({
      graph: {
        nodes: [
          createStyledNode('storefront', 'Storefront', '#0C0C09', 25),
          createStyledNode('gateway', 'API', '#312C85', 31),
          createStyledNode('checkout', 'Checkout', '#0C0C09', 25),
          createStyledNode('orders', 'Orders', '#16A34A', 24),
          createStyledNode('inventory', 'Inventory', '#D97706', 23),
          createStyledNode('payments', 'Payments', '#312C85', 23),
          createStyledNode('notify', 'Notify', '#0C0C09', 20)
        ],
        edges: [
          createStyledEdge('storefront-gateway', 'storefront', 'gateway', true),
          createStyledEdge('gateway-checkout', 'gateway', 'checkout', true),
          createStyledEdge('checkout-orders', 'checkout', 'orders', true),
          createStyledEdge('checkout-inventory', 'checkout', 'inventory', true),
          createStyledEdge('checkout-payments', 'checkout', 'payments', false),
          createStyledEdge('orders-notify', 'orders', 'notify', false),
          createStyledEdge('inventory-orders', 'inventory', 'orders', false)
        ]
      },
      renderer,
      layout: createCircularLayout({ radius: 168, startAngle: -Math.PI / 2 }),
      viewport: createViewport({
        width: container.clientWidth,
        height: container.clientHeight
      }),
      interactionStyles: {
        hover: {
          node: { stroke: paint.hover, strokeWidth: 4 },
          edge: { stroke: paint.hover, strokeWidth: 4 }
        },
        selection: {
          node: { stroke: paint.accent, strokeWidth: 5 },
          edge: { stroke: paint.accent, strokeWidth: 4 }
        },
        focus: {
          node: { stroke: paint.focus, strokeWidth: 3 },
          edge: { stroke: paint.focus, strokeWidth: 3 }
        }
      },
      theme: {
        backgroundColor: paint.page,
        node: {
          fill: '#0C0C09',
          stroke: paint.outline,
          strokeWidth: 3,
          radius: 22
        },
        edge: {
          stroke: paint.edge,
          strokeWidth: 2,
          arrow: { end: true, size: 8 }
        },
        label: {
          fill: paint.text,
          fontSize: 13,
          fontWeight: '700'
        }
      }
    })

    cleanups.push(() => engine.destroy())
    engine.mount(container)
    const disposeInput = attachGraphInput(container, engine, renderer)
    cleanups.push(disposeInput)
    const repaint = () => {
      const paint = productPaint()
      engine.setStyleRules({
        nodes: [
          {
            id: 'gallery-appearance',
            appearance: {
              node: { stroke: paint.outline },
              label: { fill: paint.text }
            }
          }
        ],
        edges: [
          {
            id: 'gallery-appearance',
            appearance: { edge: { stroke: paint.edge } }
          }
        ]
      })
    }
    repaint()

    const ready = engine.runLayout({ fitToView: { padding: 48 } }).then(() => {
      if (disposed) return
      // Paint now so "interactive" never shows an empty canvas; WebKit runs
      // the scheduled first frame noticeably later than Chromium.
      engine.render()
      const exploration = createGraphExploration(engine, {
        subscribe(refresh) {
          return engine.onAnyLifecycle((event) => {
            if (
              event.type === 'view:changed' ||
              event.type === 'view:error' ||
              event.type === 'render:after'
            ) {
              refresh()
            }
          })
        }
      })
      cleanups.push(() => exploration.destroy())
      cleanups.push(
        attachGraphCompanion(companion, exploration, {
          label: 'Commerce sample graph items',
          searchLabel: 'Find a sample service or connection'
        })
      )
    })
    return { dispose, repaint, ready }
  } catch (error) {
    dispose()
    throw error
  }
}

function createStyledNode(
  id: string,
  label: string,
  fill: string,
  radius: number
) {
  return {
    id,
    label,
    attributes: {
      [GRAPHORA_STYLE_ATTRIBUTE]: {
        fill,
        radius,
        label: {
          fontWeight: '800'
        }
      }
    }
  }
}

function createStyledEdge(
  id: string,
  source: string,
  target: string,
  curved: boolean
) {
  return {
    id,
    source,
    target,
    directed: true,
    attributes: {
      [GRAPHORA_STYLE_ATTRIBUTE]: {
        strokeWidth: curved ? 2.5 : 1.5,
        curved
      }
    }
  }
}
