import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { createRadialLayout, createTreeLayout } from '@graphspotlight/layouts'
import {
  CanvasGraphRenderer,
  GRAPHORA_NODE_SIZE_ATTRIBUTE
} from '@graphspotlight/renderer'

const card = { width: 132, height: 44 }
const teams: Record<string, Record<string, number>> = {
  Technology: { Platform: 7, Product: 5, Data: 3, Security: 4 },
  Finance: { Accounting: 3, Controlling: 2, Audit: 0 },
  Operations: { Support: 9, Facilities: 2 },
  Marketing: { Brand: 2, Events: 3 }
}

const names = ['Management']
const edges: { source: string; target: string; directed: true }[] = []
function add(source: string, target: string) {
  names.push(target)
  edges.push({ source, target, directed: true })
}
for (const [area, groups] of Object.entries(teams)) {
  add('Management', area)
  for (const [group, people] of Object.entries(groups)) {
    add(area, group)
    for (let person = 1; person <= people; person++)
      add(group, `${group} ${person}`)
  }
}

export const company = {
  nodes: names.map((id) => ({
    id,
    attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: card }
  })),
  edges
}

export const arrangements = {
  // Stacks the leaves only if the tree would get very wide.
  auto: () => createTreeLayout(),
  row: () => createTreeLayout({ leafPlacement: 'row' }),
  stacked: () => createTreeLayout({ leafPlacement: 'stacked' }),
  columns: () =>
    createTreeLayout({ leafPlacement: 'stacked', maxLeavesPerColumn: 4 }),
  even: () => createRadialLayout({ rootId: 'Management', placement: 'even' }),
  subtree: () =>
    createRadialLayout({ rootId: 'Management', placement: 'subtree' })
}
export type Arrangement = keyof typeof arrangements

export function mountOrgChart(
  host: HTMLElement,
  onArranged: (size: { width: number; height: number }) => void
) {
  const { width, height } = card
  const renderer = new CanvasGraphRenderer({
    visuals: {
      node: () => ({
        bounds: () => ({
          minX: -width / 2,
          minY: -height / 2,
          maxX: width / 2,
          maxY: height / 2
        }),
        draw(context, { node }) {
          context.font = '600 15px system-ui, sans-serif'
          context.textAlign = 'center'
          context.textBaseline = 'middle'
          context.fillStyle = '#1b2b3d'
          context.fillText(String(node.id), 0, 0, width - 12)
        },
        hitTest: () => true
      })
    }
  })
  const engine = createGraphEngine({
    graph: company,
    renderer,
    theme: {
      backgroundColor: '#ffffff',
      node: { shape: 'rounded-rect', fill: '#eaf2fb', stroke: '#3b6ea8' },
      edge: { stroke: '#64748b', strokeWidth: 2, arrow: { end: true } }
    }
  })
  engine.mount(host)
  const detach = attachGraphInput(host, engine, renderer)

  async function arrange(name: Arrangement): Promise<void> {
    await engine.startLayout(arrangements[name](), {
      // The layout reserves the size of each card and 8 units around it.
      measureNodes: { padding: 8 },
      fitToView: { padding: 20, extent: 'rendered' }
    }).finished
    const points = engine.snapshot().nodes.map(({ position }) => position!)
    const span = (values: number[]) => Math.max(...values) - Math.min(...values)
    onArranged({
      width: Math.round(span(points.map(({ x }) => x)) + width),
      height: Math.round(span(points.map(({ y }) => y)) + height)
    })
  }
  return {
    arrange,
    destroy() {
      detach()
      engine.destroy()
    }
  }
}
