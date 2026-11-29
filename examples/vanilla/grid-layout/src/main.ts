import { createGraphEngine } from '@graphspotlight/engine'
import { applyNoOverlap, createGridLayout } from '@graphspotlight/layouts'
import {
  GRAPHORA_STYLE_ATTRIBUTE,
  createViewport
} from '@graphspotlight/renderer'

import { observeDemoFit } from '../../../shared/demo-fit'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'

const container = document.querySelector<HTMLDivElement>('#graph')

if (container === null) {
  throw new Error('Missing graph container.')
}

const teams = [
  ['ingest', 'Ingest', '#0ea5e9'],
  ['normalize', 'Normalize', '#14b8a6'],
  ['layout', 'Layout', '#f97316'],
  ['render', 'Render', '#8b5cf6'],
  ['interact', 'Interact', '#22c55e'],
  ['docs', 'Docs', '#64748b'],
  ['qa', 'QA', '#ef4444'],
  ['release', 'Release', '#eab308']
] as const

void main()

async function main(): Promise<void> {
  const graph = {
    nodes: teams.map(([id, label, fill]) => ({
      id,
      label,
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          fill,
          radius: label.length > 6 ? 24 : 21
        }
      }
    })),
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
      target,
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          stroke: '#94a3b8',
          strokeWidth: 1.6
        }
      }
    }))
  }

  const renderer = new DemoShellRenderer({
    labels: { sizeToNode: { basis: 'screen' } }
  })
  const engine = createGraphEngine({
    graph,
    renderer,
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    }),
    theme: {
      backgroundColor: '#f8fafc',
      edge: { arrow: { end: true, size: 7 } },
      label: { fontSize: 12 }
    }
  })

  engine.mount(container)

  const gridResult = createGridLayout({
    columns: 4,
    cellWidth: 70,
    cellHeight: 58
  }).run(engine.snapshot())
  const readableResult = applyNoOverlap(gridResult, {
    minimumDistance: 72,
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
