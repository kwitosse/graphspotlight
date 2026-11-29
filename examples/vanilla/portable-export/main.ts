import { explainAvailability } from '../../shared/action-availability.js'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  DEFAULT_INTERACTION_RENDER_STATE,
  GRAPHORA_STYLE_ATTRIBUTE,
  createCanvasRingVisual,
  createViewport,
  type GraphImageExportOptions
} from '@graphspotlight/renderer'

const form = document.querySelector('form')!
const graph = document.querySelector<HTMLDivElement>('#graph')!
const button = form.querySelector('button')!
const status = document.querySelector('output')!
const download = document.querySelector<HTMLAnchorElement>('#download')!
const renderer = new CanvasGraphRenderer({ labels: { mode: 'all' } })
const engine = createGraphEngine({
  renderer,
  graph: {
    nodes: [
      {
        id: 'build',
        label:
          'build-release-for-an-unusually-long-package-name\n日本語  Cafe\u0301',
        position: { x: -158, y: -46 }
      },
      {
        id: 'review',
        label: 'مراجعة  2026',
        position: { x: 126, y: -24 },
        attributes: {
          [GRAPHORA_STYLE_ATTRIBUTE]: { label: { direction: 'rtl' } }
        }
      },
      { id: 'publish', label: 'Publish', position: { x: 64, y: 102 } }
    ],
    edges: [
      { id: 'pipeline', source: 'build', target: 'review', directed: true },
      {
        id: 'retry',
        source: 'build',
        target: 'review',
        directed: true,
        attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { strokeDash: [8, 4] } }
      },
      { id: 'loop', source: 'review', target: 'review', directed: true },
      { id: 'delivery', source: 'review', target: 'publish', directed: true }
    ]
  },
  displayDetail: { mode: 'off' },
  viewport: createViewport({
    width: graph.clientWidth,
    height: graph.clientHeight,
    center: { x: -20, y: 10 }
  }),
  theme: {
    node: { radius: 22 },
    edge: { strokeWidth: 2, stroke: '#64748b' },
    label: {
      fontFamily: '"Graphora fixture fallback", "Noto Sans", sans-serif',
      fontSize: 16,
      maxWidth: 225,
      maxLines: 3,
      lineHeight: 21,
      fill: '#0f172a',
      backgroundFill: '#f8fafc'
    }
  }
})

function selected(name: string): string {
  return form.querySelector<HTMLSelectElement>(`select[name="${name}"]`)!.value
}

function paint(): void {
  engine.setViewport({ zoom: Number(selected('zoom')) })
  engine.render()
}

async function start(): Promise<void> {
  renderer.setVisuals({
    node: (node) =>
      node.id === 'publish'
        ? createCanvasRingVisual({ radius: 19, innerRadius: 10 })
        : null
  })
  engine.mount(graph)
  engine.updateNodeMeasurements([{ id: 'build', width: 146, height: 58 }])
  engine.setInteractionState({
    ...DEFAULT_INTERACTION_RENDER_STATE,
    selectedNodeIds: ['build', 'review']
  })
  await document.fonts.ready
  renderer.invalidateLabels()
  paint()
  form.querySelector('select[name="zoom"]')!.addEventListener('change', paint)
  form.addEventListener('change', () => {
    explainAvailability(
      form.querySelector<HTMLSelectElement>('select[name="ratio"]')!,
      form.querySelector<HTMLElement>('#ratio-help')!,
      selected('format') === 'SVG'
        ? 'PNG resolution applies only to PNG files. SVG stays vector at any size.'
        : null
    )
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const scope = selected('scope') as GraphImageExportOptions['scope']
    const format = selected('format')
    const background = selected('background')
    const options = {
      scope,
      padding: 12,
      backgroundColor:
        background === 'Dark'
          ? '#1e293b'
          : background === 'Light'
            ? '#ffffff'
            : 'transparent'
    }
    try {
      const result =
        format === 'PNG'
          ? renderer.exportImage({
              ...options,
              pixelRatio: Number(selected('ratio')),
              assets: 'error'
            })
          : renderer.exportSvg({ ...options, unsupportedVisuals: 'error' })
      const omitted = result.omittedLayerIds?.join(', ')
      download.href = result.dataUrl
      download.download = `portable-${scope}.${format.toLowerCase()}`
      download.hidden = false
      status.value = `${format} · ${scope} · ${result.width} × ${result.height} · ${background}${omitted ? ` · Omitted layers: ${omitted}` : ''}`
    } catch (error) {
      status.value = error instanceof Error ? error.message : String(error)
    }
  })
  button.disabled = false
  status.value = 'Ready. Glyph coverage depends on the local fonts.'
}

void start().catch((error: unknown) => {
  status.value = error instanceof Error ? error.message : String(error)
})
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) engine.destroy()
})
