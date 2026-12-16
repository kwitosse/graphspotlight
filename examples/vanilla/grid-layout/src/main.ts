import { networkTheme } from '../../../shared/quick-start.js'
import { createGraphEngine } from '@graphspotlight/engine'
import { applyNoOverlap, createGridLayout } from '@graphspotlight/layouts'
import { createViewport } from '@graphspotlight/renderer'

import { observeDemoFit } from '../../../shared/demo-fit'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'

const container = document.querySelector<HTMLDivElement>('#graph')

if (container === null) {
  throw new Error('Missing graph container.')
}

const teams = [
  ['ingest', 'Ingest'],
  ['normalize', 'Normalize'],
  ['layout', 'Layout'],
  ['render', 'Render'],
  ['interact', 'Interact'],
  ['docs', 'Docs'],
  ['qa', 'QA'],
  ['release', 'Release']
] as const

void main()

async function main(): Promise<void> {
  const graph = {
    nodes: teams.map(([id, label]) => ({ id, label })),
    edges: [
      ['ingest', 'normalize'],
      ['normalize', 'layout'],
      ['layout', 'render'],
      ['render', 'interact'],
      ['docs', 'qa'],
      ['qa', 'release'],
      ['interact', 'docs']
    ].map(([source, target]) => ({
      id: `${source}-${target}`,
      source,
      target
    }))
  }

  const renderer = new DemoShellRenderer({
    labels: { minZoom: 0 }
  })
  const engine = createGraphEngine({
    graph,
    renderer,
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    }),
    theme: { ...networkTheme, node: { ...networkTheme.node, radius: 17 } }
  })

  engine.mount(container)

  const gridResult = createGridLayout({
    columns: 4,
    cellWidth: 100,
    cellHeight: 86
  }).run(engine.snapshot())
  const readableResult = applyNoOverlap(gridResult, {
    minimumDistance: 92,
    iterations: 10
  })

  engine.applyLayoutResult(readableResult)
  const stopFit = observeDemoFit(container, engine, () => {
    const bounds = engine.store.getBounds()
    if (!bounds) return null
    return {
      minX: bounds.minX - 46,
      minY: bounds.minY - 46,
      maxX: bounds.maxX + 46,
      maxY: bounds.maxY + 46
    }
  })
  window.addEventListener('pagehide', (event) => {
    if (event.persisted) return
    stopFit()
    engine.destroy()
  })
}
