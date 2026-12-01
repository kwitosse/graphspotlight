import {
  attachGraphCompanion,
  attachGraphInput,
  highlightNeighborhood,
  createGraphExploration
} from '@graphspotlight/interactions'
import { createGraphEngine } from '@graphspotlight/engine'
import { createViewport } from '@graphspotlight/renderer'
import { services, edges, serviceSymbols } from './commerce-map.js'

import {
  paintProductStrokes,
  productPaint
} from '../../shared/product-paint.js'
import { ProductRenderer } from '../../shared/product-renderer.js'

export function mountHeroGraph(
  container: HTMLDivElement,
  companion: HTMLElement
) {
  const cleanups: (() => void)[] = []
  let disposed = false
  function dispose(): void {
    disposed = true
    for (const cleanup of cleanups.splice(0).reverse()) {
      try {
        cleanup()
      } catch {
        // Continue releasing other owners even if one cleanup fails.
      }
    }
  }

  try {
    const paint = productPaint()
    class GalleryRenderer extends ProductRenderer {
      override render(
        ...[snapshot, frame]: Parameters<ProductRenderer['render']>
      ) {
        super.render(paintProductStrokes(snapshot, paint), frame)
      }
    }
    const renderer = new GalleryRenderer({ labels: { mode: 'all' } })
    renderer.addLayer(serviceSymbols())
    const compact = container.clientWidth < 510
    const nodes = compact
      ? services.map((node) => ({
          ...node,
          position: { x: node.position.x * 0.63, y: node.position.y * 1.18 }
        }))
      : services
    const engine = createGraphEngine({
      graph: { nodes, edges },
      renderer,
      viewport: createViewport({
        width: container.clientWidth,
        height: container.clientHeight
      }),
      interactionStyles: {
        highlight: {
          node: { stroke: paint.path, strokeWidth: 2.5 },
          edge: { stroke: paint.path, strokeWidth: 3 },
          label: { fill: paint.text }
        },
        dimmed: {
          node: { opacity: 0.42 },
          edge: { opacity: 0.4 },
          label: { fill: paint.muted }
        },
        hover: {
          node: { stroke: paint.hover, strokeWidth: 4 },
          edge: { stroke: paint.hover, strokeWidth: 4 }
        },
        selection: {
          node: { stroke: paint.accent, strokeWidth: 5 },
          edge: { stroke: paint.accent, strokeWidth: 4 }
        },
        focus: {
          node: { stroke: paint.focus, strokeWidth: 3 },
          edge: { stroke: paint.focus, strokeWidth: 3 }
        }
      },
      theme: {
        backgroundColor: paint.page,
        node: {
          fill: '#297668',
          stroke: paint.outline,
          strokeWidth: 2,
          radius: 14
        },
        edge: {
          stroke: paint.edge,
          strokeWidth: 1.5,
          arrow: { end: true, size: 8 }
        },
        label: {
          fill: paint.text,
          fontSize: 14,
          fontWeight: '600'
        }
      }
    })

    cleanups.push(() => engine.destroy())
    engine.mount(container)
    const disposeInput = attachGraphInput(container, engine, renderer)
    cleanups.push(disposeInput)
    const repaint = () => {
      const paint = productPaint()
      engine.setStyleRules({
        nodes: [
          {
            id: 'gallery-appearance',
            appearance: {
              node: { stroke: paint.outline },
              label: { fill: paint.text }
            }
          }
        ],
        edges: [
          {
            id: 'gallery-appearance',
            appearance: { edge: { stroke: paint.edge } }
          }
        ]
      })
    }
    repaint()

    const picker = document.querySelector<HTMLSelectElement>('#service-picker')!
    const detail = document.querySelector<HTMLElement>('#service-detail')!
    const fitButton = document.querySelector<HTMLButtonElement>('#map-fit')!
    const overview = detail.cloneNode(true) as HTMLElement
    const edgeOption = new Option('Selected connection', 'connection')
    edgeOption.disabled = edgeOption.hidden = true
    picker.add(edgeOption)
    const events = new AbortController()
    cleanups.push(() => {
      events.abort()
      picker.disabled = fitButton.disabled = true
      picker.length = 1
    })
    for (const node of services) picker.add(new Option(node.label, node.id))
    picker.disabled = fitButton.disabled = false
    picker.addEventListener(
      'change',
      () =>
        engine.setInteractionState({
          ...engine.getInteractionState(),
          selectedNodeIds: picker.value ? [picker.value] : [],
          selectedEdgeIds: []
        }),
      { signal: events.signal }
    )
    const fit = () => engine.fitToView({ extent: 'rendered', padding: 26 })
    fitButton.addEventListener('click', fit, { signal: events.signal })
    let fittedViewport = engine.getViewport()
    fit()
    let lastSelection = ''
    const label = (id: string) => services.find((node) => node.id === id)!.label
    cleanups.push(
      engine.onLifecycle('render:after', () => {
        // The engine owns surface observation. Reframe only after its dimensions
        // change so wheel and pinch navigation retain their camera.
        const viewport = engine.getViewport()
        if (
          viewport.width !== fittedViewport.width ||
          viewport.height !== fittedViewport.height
        ) {
          fittedViewport = viewport
          if (viewport.width > 32 && viewport.height > 32) fit()
        }
        const state = engine.getInteractionState()
        const node = services.find(
          (node) => node.id === state.selectedNodeIds.at(-1)
        )
        const edge = edges.find(
          (edge) => edge.id === state.selectedEdgeIds.at(-1)
        )
        const key = node?.id ?? edge?.id ?? ''
        if (key === lastSelection) return
        lastSelection = key
        edgeOption.hidden = !edge || Boolean(node)
        picker.value = node?.id ?? (edge ? 'connection' : '')
        const related = node
          ? highlightNeighborhood(engine.snapshot(), { nodeId: node.id })
          : null
        engine.setInteractionState({
          ...state,
          highlightedNodeIds:
            related?.highlightedNodeIds ??
            (edge ? [edge.source, edge.target] : []),
          highlightedEdgeIds:
            related?.highlightedEdgeIds ?? (edge ? [edge.id] : [])
        })
        if (!node && !edge) {
          detail.replaceChildren(
            ...Array.from(overview.cloneNode(true).childNodes)
          )
          return
        }
        const heading = document.createElement('h2')
        const summary = document.createElement('p')
        heading.textContent =
          node?.label ?? label(edge!.source) + ' → ' + label(edge!.target)
        summary.textContent =
          node?.data.description ??
          'A direct service call in this sample network.'
        detail.replaceChildren(heading, summary)
        if (!node) return
        const incoming = edges
          .filter((edge) => edge.target === node.id)
          .map((edge) => label(edge.source))
        const outgoing = edges
          .filter((edge) => edge.source === node.id)
          .map((edge) => label(edge.target))
        for (const [title, names] of [
          ['Called by', incoming],
          ['Calls', outgoing]
        ] as const) {
          if (!names.length) continue
          const caption = document.createElement('strong')
          caption.className = 'relation-label'
          caption.textContent = title
          const line = document.createElement('p')
          line.append(caption, names.join(' · '))
          detail.append(line)
        }
      })
    )
    const ready = Promise.resolve().then(() => {
      if (disposed) return
      engine.render()
      const exploration = createGraphExploration(engine, {
        subscribe(refresh) {
          return engine.onAnyLifecycle((event) => {
            if (
              event.type === 'view:changed' ||
              event.type === 'view:error' ||
              event.type === 'render:after'
            ) {
              refresh()
            }
          })
        }
      })
      cleanups.push(() => exploration.destroy())
      cleanups.push(
        attachGraphCompanion(companion, exploration, {
          label: 'Commerce sample graph items',
          searchLabel: 'Find a sample service or connection'
        })
      )
    })
    return { dispose, repaint, ready }
  } catch (error) {
    dispose()
    throw error
  }
}
