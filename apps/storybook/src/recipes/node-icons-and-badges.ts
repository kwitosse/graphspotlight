import { createGraphEngine, type NodeStyleRule } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createCanvasImageCache,
  createViewport,
  type NodeBadge,
  type NodeBadgePosition,
  type NodeStyleInput
} from '@graphspotlight/renderer'
import { WebGLGraphRenderer } from '@graphspotlight/renderer-webgl'

type Account = {
  kind: 'person' | 'server' | 'document' | 'company'
  alerts?: number
  online?: boolean
  locked?: boolean
}

// SVG path data on a 24 x 24 grid, as in the icons of @mdi/js.
const person =
  'M12 4a4 4 0 1 1 0 8a4 4 0 1 1 0-8M12 14c4.4 0 8 1.8 8 4v2H4v-2c0-2.2 3.6-4 8-4z'
// Any image URL works. This one is inline, so the example needs no server.
const logo =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64">' +
      '<path fill="#0f766e" d="M0 0h64v64H0z"/>' +
      '<path fill="#99f6e4" d="M12 52V24l20-12 20 12v28H38V38H26v14z"/></svg>'
  )

const lock =
  'M12 2a5 5 0 0 0-5 5v3H5v12h14V10h-2V7a5 5 0 0 0-5-5zM9 7a3 3 0 1 1 6 0v3H9z'

const looks: Record<Account['kind'], NodeStyleInput> = {
  person: { icon: person },
  server: { icon: 'server', fill: '#0f766e', shape: 'rounded-rect' },
  document: { icon: 'document', fill: '#fde68a', iconColor: '#78350f' },
  company: { image: logo, imageFit: 'cover' }
}

export type LabelPlace = 'below' | 'inside'
export interface BadgeControls {
  corner: NodeBadgePosition
  labels: LabelPlace
}

function rules({
  corner,
  labels
}: BadgeControls): readonly NodeStyleRule<Account>[] {
  return [
    {
      id: 'kind',
      appearance: ({ data }) => ({ node: looks[data!.kind] })
    },
    {
      id: 'status',
      appearance: ({ data }) => {
        const badges: NodeBadge[] = []
        if (data!.alerts)
          badges.push({
            position: corner,
            text: data!.alerts > 99 ? '99+' : data!.alerts
          })
        if (data!.online)
          badges.push({ position: 'bottom-left', color: '#16a34a' })
        if (data!.locked)
          badges.push({
            position: 'top-left',
            icon: lock,
            size: 16,
            color: '#fef3c7',
            textColor: '#92400e'
          })
        return { node: { badges } }
      }
    },
    {
      id: 'inside',
      when: ({ id }) => id === 'ledger' || id === 'review',
      appearance: {
        node: { icon: 'none', shape: 'rounded-rect' },
        label: { placement: labels }
      }
    }
  ]
}

export function mountNodeIconsAndBadges(
  surface: HTMLElement,
  controls: BadgeControls,
  backend: 'canvas' | 'webgl' = 'canvas'
) {
  // Optional. Share one cache when several graphs show the same images.
  const images = createCanvasImageCache()
  const renderer =
    backend === 'webgl'
      ? new WebGLGraphRenderer<Account>({ images })
      : new CanvasGraphRenderer<Account>({ images })
  const wide = { 'graphora:nodeSize': { width: 110, height: 34 } }
  const engine = createGraphEngine<Account>({
    renderer,
    viewport: createViewport({
      width: surface.clientWidth,
      height: surface.clientHeight,
      zoom: 1.4
    }),
    styleRules: { nodes: rules(controls) },
    graph: {
      nodes: [
        {
          id: 'anna',
          label: 'Anna',
          position: { x: -150, y: -50 },
          data: { kind: 'person', alerts: 3, online: true }
        },
        {
          id: 'shell',
          label: 'Shell company',
          position: { x: -50, y: -50 },
          data: { kind: 'company', alerts: 120 }
        },
        {
          id: 'host',
          label: 'Mail server',
          position: { x: 50, y: -50 },
          data: { kind: 'server', online: true }
        },
        {
          id: 'invoice',
          label: 'Invoice',
          position: { x: 150, y: -50 },
          data: { kind: 'document', locked: true }
        },
        {
          id: 'ledger',
          label: 'Ledger of the holding company, 2024 to 2026',
          position: { x: -80, y: 50 },
          attributes: wide,
          data: { kind: 'server', alerts: 1 }
        },
        {
          id: 'review',
          label: 'In review',
          position: { x: 80, y: 50 },
          attributes: wide,
          data: { kind: 'document' }
        }
      ],
      edges: [
        { id: 'owns', source: 'anna', target: 'shell' },
        { id: 'uses', source: 'shell', target: 'host' },
        { id: 'sends', source: 'host', target: 'invoice' },
        { id: 'books', source: 'shell', target: 'ledger' },
        { id: 'checks', source: 'ledger', target: 'review' }
      ]
    }
  })
  engine.mount(surface)
  engine.render()

  return {
    show: (next: BadgeControls) => engine.setStyleRules({ nodes: rules(next) }),
    svg: () => renderer.exportSvg({ scope: 'graph', scale: 2 }).svg,
    destroy: () => {
      engine.destroy()
      images.dispose()
    }
  }
}
