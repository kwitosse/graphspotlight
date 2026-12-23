import { createGraphEngine } from '@graphspotlight/engine'
import { createGridLayout } from '@graphspotlight/layouts'
import {
  GRAPHORA_STYLE_ATTRIBUTE,
  createViewport,
  createCanvasImageCache,
  createCanvasImageVisual
} from '@graphspotlight/renderer'
import type { GraphImageExportOptions } from '@graphspotlight/renderer'

import { observeDemoFit } from '../../../shared/demo-fit.js'
import { darkPaint } from '../../../shared/demo-paint.js'
import { DemoShellRenderer, demoPaint } from '../../../shared/demo-shell.js'
import './style.css'
import { attachAnnotationsDemo } from './annotations-demo.js'
import { attachFlowDemo } from './flow-demo.js'
import { attachStyleDemo } from './style-demo.js'
import { groveGraph, grovePoster, showLiveExport } from './live-preview.js'
import { frameGraphImage } from '../../../shared/export-frame.js'

/** Names what a bitmap or SVG could not include, so a missing layer is never silent. */
function describeOmissions(
  layerIds: readonly string[] | undefined,
  fallbacks: number
): string {
  const parts: string[] = []
  if (layerIds?.length) parts.push(`omitted layers: ${layerIds.join(', ')}`)
  if (fallbacks) parts.push(`${fallbacks} image fallback(s)`)
  return parts.length ? ` · ${parts.join('; ')}` : ''
}

function requiredElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector)
  if (element === null)
    throw new Error(`Missing image export element ${selector}.`)
  return element
}
const container = requiredElement<HTMLDivElement>('#graph')
const exportButton = requiredElement<HTMLButtonElement>('#export-image')
const status = requiredElement<HTMLOutputElement>('#export-status')
const nodeRadius = 22
// The Storybook frame shows one graph and a live preview of the exported file.
const inStorybook = Boolean(document.documentElement.dataset.storybookEmbed)
/** Fill colors encode the pipeline stage; the legend beside the canvas names them. */
const stageColors = {
  intake: '#0f766e',
  processing: '#4f46e5',
  output: '#c2410c'
} as const
/**
 * The default renderer limits (4096 px per side) are a safety budget, not a
 * quality target: a wide graph at 3× needs more. Stay within the hard canvas
 * ceilings (8192 px, 32 MP) so the export either succeeds or reports clearly.
 */
const highResolutionLimits = { maxDimension: 8192, maxPixels: 32_000_000 }

void main()

async function main(): Promise<void> {
  let detachAnnotations: (() => void) | undefined
  const renderer = new DemoShellRenderer(
    inStorybook
      ? {}
      : { labels: { mode: 'placement', minZoom: 0, collisionPadding: 2 } }
  )
  const engine = createGraphEngine({
    graph: inStorybook
      ? groveGraph
      : {
          nodes: [
            {
              id: 'ingest',
              label: 'Ingest',
              attributes: {
                [GRAPHORA_STYLE_ATTRIBUTE]: { fill: stageColors.intake }
              }
            },
            {
              id: 'normalize',
              label: 'Normalize',
              attributes: {
                [GRAPHORA_STYLE_ATTRIBUTE]: { fill: stageColors.intake }
              }
            },
            {
              id: 'layout',
              label: 'Layout',
              attributes: {
                [GRAPHORA_STYLE_ATTRIBUTE]: { fill: stageColors.processing }
              }
            },
            {
              id: 'render',
              label: 'Render',
              attributes: {
                [GRAPHORA_STYLE_ATTRIBUTE]: { fill: stageColors.processing }
              }
            },
            {
              id: 'export',
              label: 'PNG & SVG',
              attributes: {
                [GRAPHORA_STYLE_ATTRIBUTE]: { fill: stageColors.output }
              }
            }
          ],
          edges: [
            { id: 'ingest-normalize', source: 'ingest', target: 'normalize' },
            { id: 'normalize-layout', source: 'normalize', target: 'layout' },
            { id: 'layout-render', source: 'layout', target: 'render' },
            { id: 'render-export', source: 'render', target: 'export' }
          ]
        },
    renderer,
    layout: createGridLayout({ columns: 5, cellWidth: 128, cellHeight: 96 }),
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    }),
    theme: {
      backgroundColor: '#f7fbff',
      node: { radius: nodeRadius },
      edge: { stroke: '#475569', strokeWidth: 2 },
      label: { fontSize: 13 }
    }
  })

  engine.mount(container)
  if (!inStorybook) await engine.runLayout()
  const stopFit = observeDemoFit(
    container,
    engine,
    () => {
      const bounds = engine.store.getBounds()
      if (!bounds) return null
      return {
        minX: bounds.minX - nodeRadius,
        minY: bounds.minY - nodeRadius,
        maxX: bounds.maxX + nodeRadius,
        maxY: bounds.maxY + nodeRadius
      }
    },
    inStorybook
      ? { padding: 32, extent: 'rendered' }
      : { padding: { top: 16, bottom: 22, left: 25, right: 42 } }
  )

  // Managed image resources use the same visual for live and detached painting.
  const swatch = document.createElement('canvas')
  swatch.width = 8
  swatch.height = 8
  const swatchContext = swatch.getContext('2d')!
  swatchContext.fillStyle = stageColors.output
  swatchContext.fillRect(0, 0, 8, 8)
  const cache = createCanvasImageCache()
  const asset = cache.acquire(swatch.toDataURL())
  await new Promise<void>((resolve, reject) => {
    const finish = () => {
      const state = asset.getState()
      if (state.status === 'ready') resolve()
      else if (state.status === 'error')
        reject(new Error('Demo asset failed to load.'))
    }
    asset.subscribe(finish)
    finish()
  })
  const imageVisual = createCanvasImageVisual(asset, {
    // Match the node diameter so relationship arrows end on the visible body.
    width: nodeRadius * 2,
    height: nodeRadius * 2
  })
  renderer.setVisuals({
    node: (node) => (node.id === 'export' ? imageVisual : null)
  })
  if (!inStorybook) {
    renderer.addLayer({
      id: 'export-overlay',
      type: 'canvas',
      svg(layer) {
        return [
          {
            type: 'rect',
            x: layer.viewport.width / 2,
            y: layer.viewport.height / 2,
            width: 2,
            height: 2,
            fill: demoPaint('#475569', '#a6b6cb')
          }
        ]
      },
      draw(context, layer) {
        context.fillStyle = demoPaint('#475569', '#a6b6cb')
        context.fillRect(
          layer.viewport.width / 2,
          layer.viewport.height / 2,
          2,
          2
        )
      }
    })
    renderer.addLayer({
      id: 'html-caption',
      type: 'html',
      mount(root) {
        const caption = document.createElement('p')
        caption.className = 'graph-caption'
        caption.textContent =
          'The HTML caption is not part of the exported image.'
        root.replaceChildren(caption)
      }
    })
  }
  renderer.invalidateVisuals()
  const detachFlow = attachFlowDemo(
    engine,
    renderer,
    requiredElement<HTMLButtonElement>('#edge-flow'),
    requiredElement<HTMLElement>('#flow-panel')
  )
  const detachStyles = attachStyleDemo(
    engine,
    renderer,
    requiredElement<HTMLElement>('#flow-panel')
  )
  window.addEventListener(
    'pagehide',
    () => {
      const errors: unknown[] = []
      for (const cleanup of [
        stopFit,
        () => detachAnnotations?.(),
        detachFlow,
        detachStyles,
        () => engine.destroy(),
        () => asset.dispose(),
        () => cache.dispose()
      ])
        try {
          cleanup()
        } catch (error) {
          errors.push(error)
        }
      if (errors.length)
        throw new AggregateError(errors, 'Export example cleanup failed.')
    },
    { once: true }
  )

  // Paint the first frame before announcing readiness. Without it WebKit can
  // report ready (and accept an export) before its first animation frame ran.
  engine.render()
  container.dataset.ready = 'true'
  document.querySelector('#open-annotations')!.addEventListener('click', () => {
    detachAnnotations ??= attachAnnotationsDemo(
      engine,
      renderer,
      requiredElement<HTMLElement>('#annotations')
    )
  })
  const edgeStyleButton = requiredElement<HTMLButtonElement>('#edge-style')
  const edgeStyleStatus =
    requiredElement<HTMLOutputElement>('#edge-style-status')
  edgeStyleStatus.dataset.sourceVersion = String(engine.snapshot().version)
  edgeStyleButton.addEventListener('click', () => {
    const active = edgeStyleButton.getAttribute('aria-pressed') !== 'true'
    engine.setStyleRules(
      active
        ? {
            edges: [
              {
                id: 'relationships',
                appearance: {
                  edge: {
                    strokeDash: [18, 14],
                    strokeDashOffset: 3,
                    startMarker: { shape: 'circle', size: 12 },
                    endMarker: { shape: 'diamond', size: 18 }
                  }
                }
              }
            ]
          }
        : {}
    )
    edgeStyleButton.setAttribute('aria-pressed', String(active))
    edgeStyleStatus.value = active
      ? 'Circle starts, diamond ends. Click a dash gap to inspect its relationship.'
      : 'Solid relationships restored.'
    edgeStyleStatus.dataset.sourceVersion = String(engine.snapshot().version)
  })
  container.addEventListener('click', (event) => {
    const box = container.getBoundingClientRect()
    const picked = engine.pick({
      x: event.clientX - box.left,
      y: event.clientY - box.top
    })
    edgeStyleStatus.value =
      picked?.type === 'edge'
        ? `Relationship ${picked.edgeId}`
        : picked?.type === 'node'
          ? `Node ${picked.nodeId}`
          : 'No relationship at this point'
    edgeStyleStatus.dataset.edgeId =
      picked?.type === 'edge' ? String(picked.edgeId) : ''
  })

  requiredElement<HTMLButtonElement>('#edge-crossings').addEventListener(
    'click',
    () => {
      stopFit()
      // Explicitly arrange this small demo fixture; the renderer stage itself never moves nodes.
      const positions = [
        ['ingest', -160, -100],
        ['normalize', 160, 100],
        ['layout', -160, 100],
        ['render', 160, -100],
        ['export', 240, -100]
      ] as const
      engine.store.updateNodePositions(
        positions.map(([id, x, y]) => ({ id, position: { x, y } }))
      )
      engine.setStyleRules({
        edges: [
          {
            id: 'crossing-demo',
            appearance: {
              edge: {
                opacity: 0.5,
                strokeWidth: 2,
                stroke: '#334155',
                endMarker: { shape: 'none' }
              }
            }
          }
        ]
      })
      renderer.setEdgeCrossings({ enabled: true, minZoom: 0, radius: 16 })
      engine.setViewport({ center: { x: 30, y: 0 }, zoom: 1 })
      engine.render()
      const report = renderer.getEdgeCrossings()
      const output = requiredElement<HTMLOutputElement>('#crossing-status')
      output.value = `${report?.bridges.length ?? 0} crossing jump; ${report?.status ?? 'pending'}. Original relationship paths remain selectable.`
      output.dataset.report = JSON.stringify(report)
      output.dataset.sourceVersion = String(engine.snapshot().version)
    }
  )

  function showExport(dataUrl: string, extension: 'png' | 'svg'): void {
    const preview = requiredElement<HTMLElement>('#export-preview')
    const image = requiredElement<HTMLImageElement>('#exported-image')
    const download = requiredElement<HTMLAnchorElement>('#download-image')
    image.alt = 'Exported service dependency graph'
    image.src = dataUrl
    download.textContent = 'Download image'
    download.href = dataUrl
    download.download = `graphora-dependencies.${extension}`
    preview.hidden = false
  }
  function bindExport(
    button: HTMLButtonElement,
    format: 'PNG' | 'SVG',
    action: () => void
  ): void {
    button.addEventListener('click', () => {
      try {
        action()
      } catch (error) {
        const diagnostic =
          error instanceof Error && error.message.trim()
            ? error.message.replace(/\s+/g, ' ').trim().slice(0, 300)
            : 'The browser could not create this image. Check image resources and browser memory, then try again.'
        const hasPrevious = Boolean(status.dataset.imageUrl)
        status.value = `${format} export failed. ${diagnostic} Retry with “${button.textContent!.trim()}”.${hasPrevious ? ' The previous successful export is still available below.' : ''}`
        if (hasPrevious) {
          requiredElement<HTMLAnchorElement>('#download-image').textContent =
            'Previous successful export — Download image'
          requiredElement<HTMLImageElement>('#exported-image').alt =
            'Previous successful export of the service dependency graph'
        }
      }
    })
  }
  function exportImage(options: GraphImageExportOptions = {}): void {
    const image = renderer.exportImage({ type: 'image/png', ...options })
    status!.value = `${image.type} ${image.width}x${image.height} ${image.backgroundColor} · source revision ${engine.snapshot().version}${describeOmissions(image.omittedLayerIds, image.assetFallbacks?.length ?? 0)}`
    status!.dataset.imageUrl = image.dataUrl
    showExport(image.dataUrl, 'png')
    status!.dataset.metadata = JSON.stringify({ ...image, dataUrl: undefined })
  }
  bindExport(exportButton, 'PNG', () => exportImage())
  bindExport(requiredElement<HTMLButtonElement>('#export-svg'), 'SVG', () => {
    const image = renderer.exportSvg({
      scope: 'graph',
      padding: 24,
      unsupportedVisuals: 'raster'
    })
    status.value = `${image.type} ${image.width}x${image.height} · source revision ${engine.snapshot().version}${describeOmissions(image.omittedLayerIds, 0)}`
    status.dataset.imageUrl = image.dataUrl
    status.dataset.metadata = JSON.stringify({
      ...image,
      svg: undefined,
      dataUrl: undefined
    })
    status.dataset.svg = image.svg
    showExport(image.dataUrl, 'svg')
  })
  bindExport(requiredElement<HTMLButtonElement>('#export-graph'), 'PNG', () =>
    exportImage({
      scope: 'graph',
      pixelRatio: 3,
      padding: 24,
      ...highResolutionLimits
    })
  )
  bindExport(
    requiredElement<HTMLButtonElement>('#export-transparent'),
    'PNG',
    () => {
      exportImage({
        scope: 'graph',
        pixelRatio: 2,
        padding: 24,
        backgroundColor: 'rgba(0, 0, 0, 0)',
        ...highResolutionLimits
      })
      status.value += demoPaint(
        ' · Transparent background: labels are dark, place on light surfaces.',
        ' · Transparent background: labels are light, place on dark surfaces.'
      )
    }
  )
  const framedButton = requiredElement<HTMLButtonElement>('#export-framed')
  framedButton.addEventListener('click', () => {
    const pixelRatio = 2
    let image: ReturnType<typeof renderer.exportImage>
    try {
      image = renderer.exportImage({
        type: 'image/png',
        scope: 'graph',
        padding: 24,
        pixelRatio,
        ...highResolutionLimits
      })
    } catch (error) {
      status.value = `PNG export failed. ${error instanceof Error ? error.message : ''} Retry with “${framedButton.textContent!.trim()}”.`
      return
    }
    const revision = engine.snapshot().version
    const frameColors = {
      page: demoPaint('#f7fbff', '#171d29'),
      text: demoPaint('#18212f', '#f1f5fb'),
      muted: demoPaint('#556474', '#b6c1d2')
    }
    void frameGraphImage({
      image: image.dataUrl,
      pixelRatio,
      title: 'Service dependency pipeline',
      subtitle: 'Arrows show the order in which each stage hands data on.',
      legend: [
        {
          label: 'Data intake',
          color: demoPaint(stageColors.intake, darkPaint(stageColors.intake)),
          shape: 'circle'
        },
        {
          label: 'Graph processing',
          color: demoPaint(
            stageColors.processing,
            darkPaint(stageColors.processing)
          ),
          shape: 'circle'
        },
        { label: 'Output', color: stageColors.output, shape: 'square' },
        {
          label: 'Hands data to',
          color: demoPaint('#475569', darkPaint('#475569')),
          shape: 'arrow'
        }
      ],
      source: `GraphSpotlight image-export example · fictional pipeline · source revision ${revision}`,
      ...(inStorybook && {
        ...grovePoster,
        legend: grovePoster.legend.map((entry) => ({
          ...entry,
          color: demoPaint(entry.color, darkPaint(entry.color))
        }))
      }),
      colors: frameColors
    }).then(
      (frame) => {
        status.value = `image/png ${frame.width}x${frame.height} ${frameColors.page} · framed with title, legend and source · source revision ${revision}${describeOmissions(image.omittedLayerIds, image.assetFallbacks?.length ?? 0)}`
        status.dataset.imageUrl = frame.dataUrl
        status.dataset.metadata = JSON.stringify({
          ...image,
          dataUrl: undefined,
          frame: { width: frame.width, height: frame.height }
        })
        showExport(frame.dataUrl, 'png')
      },
      (error: unknown) => {
        status.value = `PNG export failed. ${error instanceof Error ? error.message : ''} Retry with “${framedButton.textContent!.trim()}”.`
      }
    )
  })
  bindExport(
    requiredElement<HTMLButtonElement>('#export-selection'),
    'PNG',
    () =>
      exportImage({
        scope: 'selection',
        nodeIds: ['render', 'export'],
        edgeIds: [],
        pixelRatio: 2,
        padding: 16,
        layers: 'none'
      })
  )
  document.querySelector('#crop-view')!.addEventListener('click', () => {
    stopFit()
    engine.setViewport({
      ...engine.getViewport(),
      zoom: 2,
      center: { x: 0, y: 0 }
    })
  })
  if (inStorybook) {
    const stopPreview = showLiveExport(container, engine, renderer)
    window.addEventListener('pagehide', stopPreview, { once: true })
  }
}
