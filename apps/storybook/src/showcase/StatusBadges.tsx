import { useCallback, useMemo, useState } from 'react'
import { GRAPHORA_NODE_SIZE_ATTRIBUTE } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  type CanvasNodeVisual
} from '@graphspotlight/renderer'
import { useLook } from './look'

const services = [
  { id: 'Storefront', x: 0, y: -150 },
  { id: 'Search', x: -230, y: -30, late: 1, detail: 'Answers take 2 seconds' },
  { id: 'Cart', x: 0, y: -10 },
  { id: 'Accounts', x: 230, y: -30 },
  {
    id: 'Payments',
    x: -115,
    y: 130,
    broken: 3,
    detail: 'The card provider rejects 3 of 10 payments'
  },
  { id: 'Shipping', x: 115, y: 130, late: 2, detail: 'Two labels are waiting' },
  { id: 'Email', x: 330, y: 130 }
]
// A phone shows the map upright.
const upright = window.innerWidth < 600
const graph = {
  nodes: services.map(({ id, x, y }) => ({
    id,
    label: id,
    position: upright ? { x: y, y: x * 0.7 } : { x, y },
    attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width: 116, height: 46 } }
  })),
  edges: [
    ['Storefront', 'Search'],
    ['Storefront', 'Cart'],
    ['Storefront', 'Accounts'],
    ['Cart', 'Payments'],
    ['Cart', 'Shipping'],
    ['Accounts', 'Email']
  ].map(([source, target]) => ({ id: source + ' ' + target, source, target }))
}

/** A card with the name inside. */
const card: CanvasNodeVisual = {
  measuredBody: 'replace',
  bounds: () => ({ minX: -58, minY: -23, maxX: 58, maxY: 23 }),
  draw(context, { node }) {
    context.beginPath()
    context.roundRect(-58, -23, 116, 46, 10)
    context.fill()
    context.stroke()
    context.fillStyle = node.style.stroke
    context.font = '600 16px Inter, system-ui, sans-serif'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(String(node.id), 0, 1)
  },
  hitTest: ({ x, y }) => Math.abs(x) <= 58 && Math.abs(y) <= 23
}

export function StatusBadges() {
  const look = useLook()
  const [open, setOpen] = useState('Payments')

  // Real buttons above the canvas: they take clicks, Tab and Enter.
  const rendererFactory = useCallback(() => {
    const renderer = new CanvasGraphRenderer({ visuals: { node: () => card } })
    const badges = new Map<string, HTMLButtonElement>()
    renderer.addLayer({
      id: 'badges',
      type: 'html',
      input: 'exclusive',
      wheel: 'graph',
      mount(root) {
        root.style.pointerEvents = 'none'
        for (const { id, broken, late, detail } of services) {
          if (!detail) continue
          const badge = document.createElement('button')
          const count = broken ?? late
          badge.type = 'button'
          badge.textContent = String(count)
          badge.setAttribute('aria-label', `${id}, ${count} problems`)
          badge.style.cssText =
            'position:absolute;min-width:28px;min-height:28px;padding:0 8px;' +
            'border:2px solid var(--product-surface);border-radius:14px;' +
            'font:700 14px/1 system-ui;pointer-events:auto;cursor:pointer;' +
            (broken
              ? 'background:#c62828;color:#fff'
              : 'background:#ffc53d;color:#3b2a00')
          badge.onclick = () => setOpen(id)
          badges.set(id, badge)
          root.append(badge)
        }
      },
      update(_root, { snapshot, worldToScreen }) {
        for (const { id, position, size } of snapshot.nodes) {
          const corner = worldToScreen({
            x: position.x + size.width / 2,
            y: position.y - size.height / 2
          })
          const badge = badges.get(String(id))
          if (badge)
            badge.style.transform = `translate(${corner.x}px, ${corner.y}px) translate(-50%, -50%)`
        }
      }
    })
    return renderer
  }, [])

  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'service',
          appearance: ({ id }: { id: string | number }) => {
            const { broken, late } = services.find((item) => item.id === id)!
            const tone = broken ? 'red' : late ? 'amber' : 'teal'
            return {
              node: { ...look.tones[tone], shape: 'rounded-rect' as const },
              label: { visible: false }
            }
          }
        }
      ]
    }),
    [look]
  )
  const { id, detail } = services.find((service) => service.id === open)!
  return (
    <>
      <Graph
        className="surface"
        ariaLabel="Services of an online shop"
        graph={graph}
        graphUpdatePolicy="preserve"
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        rendererFactory={rendererFactory}
        fitToViewOnLayout={{ padding: 36, extent: 'rendered' }}
      />
      <p className="status" role="status">
        <strong>{id}:</strong> {detail}
      </p>
    </>
  )
}
