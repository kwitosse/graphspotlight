import type { GraphEngine } from '@graphspotlight/engine'
import type { CanvasGraphRenderer } from '@graphspotlight/renderer'

/** Application-signalled activity; never writes source records or selection. */
export function attachFlowDemo(
  engine: GraphEngine,
  renderer: CanvasGraphRenderer,
  button: HTMLButtonElement,
  host: HTMLElement
): () => void {
  const document = host.ownerDocument,
    root = document.createElement('section')
  root.setAttribute('aria-label', 'Active directed relationships')
  const list = document.createElement('ul'),
    pause = document.createElement('button'),
    status = document.createElement('output')
  pause.type = 'button'
  pause.textContent = 'Pause relationship flow'
  pause.setAttribute('aria-pressed', 'false')
  status.id = 'flow-status'
  status.setAttribute('aria-live', 'polite')
  status.value = 'Activity flow disabled.'
  const active = new Set(
    engine
      .snapshot()
      .edges.slice(0, 2)
      .map((edge) => String(edge.id))
  )
  const cleanups: (() => void)[] = []
  let enabled = false,
    paused = false,
    frames = 0
  const sourceContext = () => ({
    source: engine.snapshot(),
    view: engine.viewSnapshot()
  })
  const configure = () => {
    renderer.setEdgeFlow({ enabled, activeEdgeIds: [...active], sourceContext })
    button.setAttribute('aria-pressed', String(enabled))
  }
  for (const edge of engine.snapshot().edges) {
    const item = document.createElement('li'),
      label = document.createElement('label'),
      checkbox = document.createElement('input')
    checkbox.type = 'checkbox'
    checkbox.checked = active.has(String(edge.id))
    label.append(
      checkbox,
      ` Active: ${String(edge.source)} → ${String(edge.target)} (${String(edge.id)})`
    )
    const change = () => {
      if (checkbox.checked) active.add(String(edge.id))
      else active.delete(String(edge.id))
      configure()
    }
    checkbox.addEventListener('change', change)
    cleanups.push(() => checkbox.removeEventListener('change', change))
    item.append(label)
    list.append(item)
  }
  const toggle = () => {
    enabled = !enabled
    configure()
  }
  const togglePause = () => {
    paused = !paused
    renderer.setEdgeFlowPaused(paused)
    pause.setAttribute('aria-pressed', String(paused))
  }
  button.addEventListener('click', toggle)
  pause.addEventListener('click', togglePause)
  cleanups.push(
    () => button.removeEventListener('click', toggle),
    () => pause.removeEventListener('click', togglePause)
  )
  const expose = () => {
    const report = renderer.getEdgeFlowReport()
    const message = report
      ? `${report.eligibleEdgeIds.length} active directed relationships; ${report.pauseReason ?? (Object.keys(report.omissions).join(', ') || report.status)}. Visible end triangles retain direction when paused.`
      : 'Activity flow disabled.'
    if (status.value !== message) status.value = message
    status.dataset.phase = String(report?.phase ?? 0)
    status.dataset.frames = String(frames)
    status.dataset.demand = String(renderer.frame?.needsFrame() ?? false)
    status.dataset.sourceVersion = String(engine.snapshot().version)
    status.dataset.dots = JSON.stringify(report?.dots.slice(0, 8) ?? [])
  }
  cleanups.push(
    engine.onLifecycle('render:after', () => {
      frames++
      expose()
    })
  )
  root.append(list, pause, status)
  const explanation = document.createElement('p')
  explanation.textContent =
    'The application marks active relationships above. Native end triangles are required; symmetric/hidden markers suppress flow. PNG and SVG export one frozen phase, not an animated document.'
  root.prepend(explanation)
  host.append(root)
  expose()
  let disposed = false
  return () => {
    if (disposed) return
    disposed = true
    const errors: unknown[] = []
    for (const cleanup of [...cleanups.reverse(), () => root.remove()])
      try {
        cleanup()
      } catch (error) {
        errors.push(error)
      }
    if (errors.length)
      throw new AggregateError(errors, 'Flow example cleanup failed.')
  }
}
