import type {
  GraphEngine,
  GraphLayoutPreviewHandle
} from '@graphspotlight/engine'
import type { GraphLayout } from '@graphspotlight/layouts'
import { fitBounds, type CanvasGraphRenderer } from '@graphspotlight/renderer'
import type { LayoutDemoNode } from './layout-update-demo.js'

/** Public Engine workflow shared by the Vanilla and thin React examples. */
export function attachLayoutPreviewDemo(
  engine: GraphEngine<LayoutDemoNode>,
  renderer: CanvasGraphRenderer<LayoutDemoNode>,
  controls: HTMLElement,
  surface: HTMLElement
): () => void {
  const section = document.createElement('details')
  section.className = 'insertion-demo'
  const summary = document.createElement('summary')
  summary.textContent = 'Try an arrangement before applying it'
  const explanation = document.createElement('p')
  explanation.textContent =
    'Load Gateway neighbors first, then preview another arrangement. Gateway stays pinned; Database and Monitor keep their application coordinates. Your camera and selection stay in place. Preview uses simple connecting lines and automatic labels; it does not rearrange independent annotations. Map projections and custom position overrides require their own preview support.'
  const actions = document.createElement('div')
  actions.className = 'insertion-actions'
  const status = document.createElement('p')
  status.setAttribute('role', 'status')
  status.dataset.previewStatus = ''
  const restoreHelp = document.createElement('p')
  restoreHelp.id = 'layout-preview-restore-help'
  restoreHelp.textContent =
    'Apply an arrangement before restoring its previous positions.'
  const details = document.createElement('p')
  details.dataset.previewDetails = ''
  details.textContent =
    'Click a shown node to inspect its displayed coordinates.'
  section.append(summary, explanation, actions, restoreHelp, status, details)
  controls.append(section)
  const lifetime = new AbortController()
  let current: GraphLayoutPreviewHandle | null = null
  let message = 'No preview yet.'
  let disposed = false
  const fixed = new Set(['gateway', 'database', 'monitor'])
  const layout: GraphLayout<LayoutDemoNode> = {
    name: 'Preview arrangement',
    run(snapshot) {
      const positions = snapshot.nodes
        .filter((node) => !fixed.has(node.key))
        .map((node, i) => ({
          id: node.id,
          key: node.key,
          position: { x: -80 + (i % 3) * 150, y: 140 + Math.floor(i / 3) * 100 }
        }))
      return { positions, bounds: null }
    }
  }
  function shown() {
    const view = engine.viewSnapshot(),
      state = current?.getState()
    const sameView =
      state?.view?.id === view.view?.id &&
      state?.view?.version === view.view?.version
    const active =
      state?.status === 'preview' &&
      state.sourceVersion === view.sourceVersion &&
      sameView
    const patch = new Map(
      active ? state.positions.map((p) => [p.key, p.position]) : []
    )
    return {
      active,
      nodes: view.nodes.flatMap((node) => {
        const position = patch.get(node.key) ?? node.position
        return position ? [{ id: node.id, key: node.key, position }] : []
      })
    }
  }
  const button = (text: string, action: () => void | Promise<void>) => {
    const node = document.createElement('button')
    node.type = 'button'
    node.textContent = text
    node.addEventListener(
      'click',
      () => {
        Promise.resolve()
          .then(action)
          .catch((error) => {
            message = error instanceof Error ? error.message : 'Action failed.'
          })
          .finally(refresh)
      },
      { signal: lifetime.signal }
    )
    actions.append(node)
    return node
  }
  const preview = button('Preview arrangement', async () => {
    if (!engine.viewSnapshot().nodes.some((node) => !fixed.has(node.key))) {
      message = 'Load Gateway neighbors to preview the movable nodes.'
      return
    }
    const job = engine.startLayoutPreview(layout)
    current = job
    message = 'Calculating arrangement…'
    refresh()
    void job.finished.catch((error) => {
      if (current === job && !disposed) {
        message = error instanceof Error ? error.message : 'Preview ended.'
        refresh()
      }
    })
    await job.ready
    if (current === job)
      message = 'Preview ready. Original positions are unchanged.'
  })
  const apply = button('Apply arrangement', async () => {
    if (!current) return
    await current.apply()
    message =
      'Arrangement applied once. Restore is available while its basis still matches.'
  })
  const discard = button('Discard preview', () => {
    current?.discard()
    message = 'Preview discarded; original arrangement shown.'
  })
  const restore = button('Restore previous arrangement', () => {
    if (!current) return
    const ownedFocus = document.activeElement === restore
    current.restore()
    if (ownedFocus && document.activeElement === restore) preview.focus()
    message = 'Previous positions restored; graph data retained.'
  })
  button('Fit shown arrangement', () => {
    const points = shown().nodes.map((node) => node.position)
    if (!points.length) return
    const minX = Math.min(...points.map((p) => p.x)),
      maxX = Math.max(...points.map((p) => p.x))
    const minY = Math.min(...points.map((p) => p.y)),
      maxY = Math.max(...points.map((p) => p.y))
    engine.setViewport(
      fitBounds(
        engine.getViewport(),
        { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY },
        { padding: 60 }
      )
    )
  })
  button('Focus shown selection', () => {
    const selected = new Set(
      engine.getInteractionState().selectedNodeIds.map(String)
    )
    const node = shown().nodes.find((node) => selected.has(node.key))
    if (!node) {
      message = 'Select a visible node first.'
      return
    }
    engine.setViewport({ center: node.position })
  })
  button('Export shown SVG', () => {
    engine.render()
    const output = renderer.exportSvg({ scope: 'graph' })
    const scope = shown().active ? `preview-${current!.runId}` : 'applied'
    surface.dataset.previewExportScope = scope
    const svg = output.svg.replace(
      /(<svg\b[^>]*>)/,
      `$1<metadata>Graphora arrangement ${scope}; source version ${engine.snapshot().version}</metadata>`
    )
    surface.dataset.previewExportSvg = svg
    const link = document.createElement('a')
    link.href = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
    link.download = `graphora-${scope}.svg`
    link.click()
    message = `Exported shown arrangement (${scope}); source JSON still contains committed positions.`
  })
  surface.addEventListener(
    'click',
    (event) => {
      const canvas = surface.querySelector('canvas')
      if (!canvas) return
      const rect = canvas.getBoundingClientRect()
      const pick = engine.pick({
        x: event.clientX - rect.left,
        y: event.clientY - rect.top
      })
      if (pick?.type === 'node') {
        const scope = shown().active
          ? `preview ${current!.runId}`
          : 'committed arrangement'
        details.textContent = `${pick.node.label ?? pick.nodeId}: shown at (${pick.node.position.x}, ${pick.node.position.y}) in ${scope}. Source role: ${pick.node.data?.role ?? 'none'}.`
        surface.dataset.previewPicked = JSON.stringify({
          id: pick.nodeId,
          position: pick.node.position,
          scope
        })
      }
    },
    { signal: lifetime.signal }
  )
  function refresh() {
    if (disposed) return
    const state = current?.getState()
    apply.disabled = state?.status !== 'preview'
    discard.disabled =
      !state || !['computing', 'preview', 'applying'].includes(state.status)
    restore.disabled = state?.status !== 'applied'
    restoreHelp.hidden = !restore.disabled
    if (restore.disabled)
      restore.setAttribute('aria-describedby', restoreHelp.id)
    else restore.removeAttribute('aria-describedby')
    status.textContent = `${message} ${state ? `Arrangement ${state.status}.` : ''}`
    surface.dataset.previewStatus = state?.status ?? 'idle'
    surface.dataset.previewState = JSON.stringify(state ?? null)
    surface.dataset.previewPositions = JSON.stringify(shown().nodes)
  }
  const off = engine.onAnyLifecycle((event) => {
    if (
      event.type === 'render:after' ||
      event.type.startsWith('layout:') ||
      event.type === 'view:changed'
    )
      refresh()
  })
  const offSource = engine.onAny(refresh)
  refresh()
  return () => {
    disposed = true
    current?.discard()
    off()
    offSource()
    lifetime.abort()
    section.remove()
  }
}
