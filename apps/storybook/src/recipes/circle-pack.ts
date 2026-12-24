import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { createCirclePackLayout } from '@graphspotlight/layouts'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

export interface Entry {
  parent: string | null
  /** Lines of code. Folders have none of their own. */
  lines?: number
}

const file = (id: string, lines: number) => {
  const cut = id.lastIndexOf('/')
  return {
    id,
    label: id.slice(cut + 1),
    data: { parent: id.slice(0, cut), lines } as Entry
  }
}
const folder = (id: string, parent: string | null = null) => ({
  id,
  label: id,
  data: { parent } as Entry
})

export const shop = {
  // Nodes are painted in this order. Folders come before what they hold.
  nodes: [
    folder('shop'),
    folder('admin'),
    folder('shop/cart', 'shop'),
    folder('shop/pay', 'shop'),
    file('shop/app.ts', 420),
    file('shop/cart/total.ts', 180),
    file('shop/cart/items.ts', 640),
    file('shop/cart/view.ts', 310),
    file('shop/cart/coupon.ts', 90),
    file('shop/pay/card.ts', 520),
    file('shop/pay/invoice.ts', 240),
    file('shop/pay/refund.ts', 130),
    file('admin/users.ts', 380),
    file('admin/roles.ts', 150),
    file('admin/report.ts', 700)
  ],
  edges: [
    { source: 'shop/app.ts', target: 'shop/cart/view.ts' },
    { source: 'shop/app.ts', target: 'shop/pay/card.ts' },
    { source: 'admin/report.ts', target: 'shop/pay/invoice.ts' }
  ]
}

export function arrangeByFolder(sizeByLines: boolean) {
  return createCirclePackLayout<Entry>({
    parentId: ({ data }) => data!.parent,
    // The square root makes the area match the number of lines.
    radius: sizeByLines ? ({ data }) => Math.sqrt(data!.lines!) * 2 : 32,
    nodeGap: 8,
    padding: 10
  })
}

export function mountCirclePack(host: HTMLElement) {
  const renderer = new CanvasGraphRenderer<Entry>({
    labels: { minZoom: 0, avoidNodeOverlap: false }
  })
  const engine = createGraphEngine<Entry>({
    graph: shop,
    renderer,
    theme: {
      backgroundColor: '#ffffff',
      node: { stroke: '#3b6ea8', strokeWidth: 1.5 },
      edge: { stroke: '#b4532a', strokeWidth: 2, arrow: { end: true } },
      label: {
        fill: '#1b2b3d',
        fontSize: 12,
        fontWeight: '600'
      }
    }
  })
  engine.mount(host)

  function arrange(sizeByLines: boolean): void {
    const layout = arrangeByFolder(sizeByLines)
    const result = layout.run(engine.snapshot())
    // A layout moves nodes. The style rule gives each one its new radius.
    const radius = new Map(
      layout
        .getDiagnostics()!
        .circles.map((circle) => [circle.id, circle.radius])
    )
    engine.setStyleRules({
      nodes: [
        {
          id: 'circle',
          appearance: ({ id, data }) => ({
            node: {
              radius: radius.get(id)!,
              // Edges run below nodes and shine through the folders.
              fill: data!.lines ? '#cfe2f7' : 'rgba(59, 110, 168, 0.1)'
            },
            label: { visible: data!.lines === undefined }
          })
        }
      ]
    })
    engine.applyLayoutResult(result)
    engine.fitToView({ padding: 16, extent: 'rendered' })
  }
  arrange(true)
  const detach = attachGraphInput(host, engine, renderer, {
    policy: { drag: false }
  })
  return {
    arrange,
    destroy() {
      detach()
      engine.destroy()
    }
  }
}
