import {
  attachGraphCompanion,
  attachGraphInput,
  highlightNeighborhood,
  createGraphExploration
} from '@graphspotlight/interactions'
import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'
import {
  services,
  mapPalette,
  edges,
  serviceSymbols,
  serviceBackdrop
} from './commerce-map.js'

function interactions(paint: ReturnType<typeof mapPalette>) {
  return {
    highlight: {
      node: { stroke: paint.outline, strokeWidth: 2.5 },
      edge: { stroke: paint.path, strokeWidth: 2.5 },
      label: { fill: paint.text }
    },
    dimmed: {
      node: { opacity: 0.84 },
      edge: { opacity: 1 },
      label: { fill: paint.muted }
    },
    hover: {
      node: { stroke: paint.hover, strokeWidth: 4 },
      edge: { stroke: paint.hover, strokeWidth: 4 }
    },
    selection: {
      node: { stroke: paint.outline, strokeWidth: 3 },
      edge: { stroke: paint.path, strokeWidth: 4 }
    },
    focus: {
      node: { stroke: paint.focus, strokeWidth: 3 },
      edge: { stroke: paint.focus, strokeWidth: 3 }
    }
  }
}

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
    let paint = mapPalette()
    class GalleryRenderer extends CanvasGraphRenderer {
      override render(
        ...[snapshot, frame]: Parameters<CanvasGraphRenderer['render']>
      ) {
        // Put the two upper labels outside the diamond, away from call paths.
        super.render(
          {
            ...snapshot,
            theme: { ...snapshot.theme, backgroundColor: paint.page },
            labels: snapshot.labels.map((label) => {
              if (label.ownerId === 'checkout')
                return { ...label, screenOffset: { x: 0, y: 5 } }
              if (label.ownerId !== 'gateway' && label.ownerId !== 'orders')
                return label
              const node = snapshot.nodes.find((n) => n.id === label.ownerId)!
              return {
                ...label,
                layoutCenter: {
                  x: node.position.x,
                  y: node.position.y - node.radius - 19 / snapshot.viewport.zoom
                }
              }
            })
          },
          frame
        )
      }
    }
    const renderer = new GalleryRenderer({
      labels: { mode: 'all', nodeGap: 10 }
    })
    renderer.addLayer(serviceBackdrop())
    renderer.addLayer(serviceSymbols())
    let compact = container.clientWidth < 430
    // Apply the same reversible transform on resize to preserve dragged nodes.
    function adaptPosition(
      id: string | number,
      { x, y }: { x: number; y: number }
    ) {
      const scale = id === 'inventory' || id === 'payments' ? 0.65 : 0.54
      return compact
        ? { x: x * scale, y: y * 1.12 }
        : { x: x / scale, y: y / 1.12 }
    }
    const nodes = compact
      ? services.map((node) => ({
          ...node,
          position: adaptPosition(node.id, node.position)
        }))
      : services
    const engine = createGraphEngine({
      graph: { nodes, edges },
      renderer,
      viewport: createViewport({
        width: container.clientWidth,
        height: container.clientHeight
      }),
      interactionStyles: interactions(paint),
      theme: {
        backgroundColor: paint.page,
        node: {
          fill: paint.path,
          stroke: paint.outline,
          strokeWidth: 2,
          radius: 14
        },
        edge: {
          stroke: paint.edge,
          strokeWidth: 1.5,
          arrow: { end: true, size: 10 }
        },
        label: {
          fill: paint.text,
          fontSize: compact ? 12 : 14,
          fontWeight: '600'
        }
      }
    })

    cleanups.push(() => engine.destroy())
    engine.mount(container)
    const disposeInput = attachGraphInput(container, engine, renderer)
    cleanups.push(disposeInput)
    const repaint = () => {
      paint = mapPalette()
      engine.setInteractionStyles(interactions(paint))
      engine.setStyleRules({
        nodes: [
          {
            id: 'gallery-appearance',
            appearance: {
              node: { stroke: paint.outline },
              label: { fill: paint.text, fontSize: compact ? 12 : 14 }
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
    const fit = () => {
      const inset = compact ? 8 : 18
      engine.fitToView({
        extent: 'rendered',
        padding: { left: inset, right: inset, top: inset + 28, bottom: inset }
      })
    }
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
          const useCompactLayout = viewport.width < 430
          if (compact !== useCompactLayout) {
            compact = useCompactLayout
            repaint()
            engine.store.updateNodePositions(
              engine.snapshot().nodes.map(({ id, position }) => ({
                id,
                position: position && adaptPosition(id, position)
              }))
            )
          }
          if (viewport.width > 40 && viewport.height > 68) fit()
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
      engine.setInteractionState({
        ...engine.getInteractionState(),
        selectedNodeIds: ['checkout']
      })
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
