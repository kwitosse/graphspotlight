import { createGraphEngine } from '@graphora/engine'
import { createCircularLayout } from '@graphora/layouts'
import {
  CanvasGraphRenderer,
  GRAPHORA_STYLE_ATTRIBUTE,
  GRAPHORA_LIGHT_THEME,
  GRAPHORA_DARK_THEME,
  type ResolvedTheme,
  createViewport
} from '@graphora/renderer'

import './style.css'

const containers = ['#graph', '#dark-graph'].map((selector) => {
  const element = document.querySelector<HTMLDivElement>(selector)
  if (element === null) throw new Error('Missing graph container.')
  return element
})
const engines: ReturnType<typeof createGraphEngine>[] = []

void Promise.all([
  main(containers[0]!, GRAPHORA_LIGHT_THEME, false),
  main(containers[1]!, GRAPHORA_DARK_THEME, true)
]).then(() => {
  const button = document.querySelector<HTMLButtonElement>('#highlight')!
  button.disabled = false
  button.addEventListener('click', () => {
    const active = button.getAttribute('aria-pressed') !== 'true'
    button.setAttribute('aria-pressed', String(active))
    for (const engine of engines) {
      engine.setInteractionState({
        highlightedNodeIds: active ? ['ingest', 'model'] : [],
        highlightedEdgeIds: active ? ['ingest-model'] : []
      })
    }
  })
})

async function main(
  container: HTMLDivElement,
  preset: ResolvedTheme,
  dark: boolean
): Promise<void> {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph: {
      nodes: [
        {
          id: 'ingest',
          label: 'Ingest',
          attributes: {
            [GRAPHORA_STYLE_ATTRIBUTE]: {
              fill: '#14b8a6',
              radius: 26,
              label: { fontWeight: '700' }
            }
          }
        },
        {
          id: 'model',
          label: 'Model',
          attributes: {
            [GRAPHORA_STYLE_ATTRIBUTE]: {
              fill: '#8b5cf6',
              radius: 30
            }
          }
        },
        {
          id: 'report',
          label: 'Preset default'
          // No item override: this node demonstrates the preset fill.
        }
      ],
      edges: [
        {
          id: 'ingest-model',
          source: 'ingest',
          target: 'model',
          label: 'features',
          attributes: {
            [GRAPHORA_STYLE_ATTRIBUTE]: {
              stroke: '#14b8a6',
              strokeWidth: 3,
              curved: true
            }
          }
        },
        {
          id: 'model-report',
          source: 'model',
          target: 'report',
          label: 'scores',
          attributes: {
            [GRAPHORA_STYLE_ATTRIBUTE]: {
              stroke: '#8b5cf6',
              strokeWidth: 3
            }
          }
        }
      ]
    },
    renderer,
    layout: createCircularLayout({ radius: 130, startAngle: -Math.PI / 2 }),
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    }),
    theme: {
      ...preset,
      node: { ...preset.node, radius: 22 },
      edge: { ...preset.edge, arrow: { ...preset.edge.arrow, size: 10 } },
      label: { ...preset.label, fontSize: 13 }
    },
    // Presets configure base tokens, while overlays keep their own precedence.
    // Bright highlight labels remain readable against the dark background.
    interactionStyles: dark
      ? {
          highlight: {
            node: { stroke: '#5eead4' },
            edge: { stroke: '#5eead4' },
            label: { fill: '#99f6e4' }
          },
          dimmed: { label: { fill: '#94a3b8' } }
        }
      : undefined
  })

  engines.push(engine)
  engine.mount(container)
  await engine.runLayout({ fitToView: { padding: 100 } })
  window.addEventListener('pagehide', () => engine.destroy(), { once: true })
  container.dataset.ready = 'true'
}
