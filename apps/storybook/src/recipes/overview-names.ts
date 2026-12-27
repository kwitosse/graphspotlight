import { createGraphEngine, type NodeStyleRule } from '@graphspotlight/engine'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

type Service = { orders: number; incident?: boolean }

export interface OverviewControls {
  /** Names of services with an incident come before all others. */
  incidentsFirst: boolean
  /** Smallest size of a node on screen, in CSS pixels. */
  minSize: number
}

function rules({
  incidentsFirst,
  minSize
}: OverviewControls): readonly NodeStyleRule<Service>[] {
  return [
    {
      id: 'size-by-orders',
      appearance: ({ data }) => ({
        node: { radius: 10 + Math.sqrt(data!.orders), minSize }
      })
    },
    {
      id: 'incident',
      when: ({ data }) => data!.incident === true,
      appearance: {
        node: { fill: '#dc2626' },
        label: { priority: incidentsFirst ? 1 : 0 }
      }
    }
  ]
}

const COLUMNS = 40
const COUNT = 1000

/** 1,000 services in a grid. A few are large, and three have an incident. */
function createServices() {
  const incidents = [215, 530, 868]
  const nodes = Array.from({ length: COUNT }, (_, index) => ({
    id: `s${index}`,
    label: `Service ${index}`,
    position: {
      x: (index % COLUMNS) * 90,
      y: Math.floor(index / COLUMNS) * 90
    },
    data: {
      orders: index % 97 === 50 ? 900 : (index * 7) % 30,
      ...(incidents.includes(index) && { incident: true })
    }
  }))
  const edges = nodes.slice(1).map(({ id }, index) => ({
    id: `calls-${id}`,
    source: `s${Math.floor(index / 3)}`,
    target: id
  }))
  return { nodes, edges }
}

export function mountOverviewNames(
  surface: HTMLElement,
  controls: OverviewControls
) {
  const renderer = new CanvasGraphRenderer<Service>()
  const engine = createGraphEngine<Service>({
    renderer,
    viewport: createViewport({
      width: surface.clientWidth,
      height: surface.clientHeight
    }),
    styleRules: { nodes: rules(controls) },
    graph: createServices()
  })
  engine.mount(surface)
  engine.fitToView({ padding: 24 })
  return {
    show: (next: OverviewControls) =>
      engine.setStyleRules({ nodes: rules(next) }),
    /** The names in the picture, for example for a text beside it. */
    names() {
      // Changes are drawn with the next frame. This draws them now.
      engine.render()
      return Array.from(
        new DOMParser()
          .parseFromString(renderer.exportSvg().svg, 'image/svg+xml')
          .querySelectorAll('text'),
        (text) => text.textContent ?? ''
      )
    },
    destroy: () => engine.destroy()
  }
}
