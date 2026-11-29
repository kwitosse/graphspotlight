import type { GraphEngine } from '@graphspotlight/engine'
import type { CanvasGraphRenderer } from '@graphspotlight/renderer'

/** Colors are presentation rules; source attributes remain unchanged. */
export function attachStyleDemo(
  engine: GraphEngine,
  renderer: CanvasGraphRenderer,
  host: HTMLElement
): () => void {
  const root = host.ownerDocument.createElement('section'),
    enable = host.ownerDocument.createElement('button'),
    change = host.ownerDocument.createElement('button'),
    finish = host.ownerDocument.createElement('button'),
    status = host.ownerDocument.createElement('output')
  root.setAttribute('aria-label', 'Native style transitions')
  enable.textContent = 'Enable color transitions'
  change.textContent = 'Change relationship colors'
  finish.textContent = 'Finish color transitions'
  for (const button of [enable, change, finish]) button.type = 'button'
  status.id = 'style-status'
  status.setAttribute('aria-live', 'polite')
  let enabled = false,
    alternate = false,
    frames = 0
  const toggle = () => {
    enabled = !enabled
    renderer.setStyleTransitions({
      enabled,
      durationMs: 1000,
      easing: 'linear'
    })
    enable.setAttribute('aria-pressed', String(enabled))
  }
  const recolor = () => {
    alternate = !alternate
    engine.setStyleRules({
      nodes: [
        {
          id: 'demo-color',
          when: (node) => node.key === 'render',
          appearance: { node: { stroke: alternate ? '#00ff00' : '#db2777' } }
        }
      ],
      edges: [
        {
          id: 'demo-color',
          when: () => true,
          appearance: { edge: { stroke: alternate ? '#00ff00' : '#475569' } }
        }
      ]
    })
  }
  const complete = () => renderer.finishCurrentStyleTransitions()
  enable.addEventListener('click', toggle)
  change.addEventListener('click', recolor)
  finish.addEventListener('click', complete)
  const expose = () => {
    const report = renderer.getStyleTransitionReport()
    status.value = report
      ? `${report.activeChannels} color transitions; ${report.status}. Geometry and source data remain unchanged.`
      : 'Color transitions disabled.'
    status.dataset.report = JSON.stringify(report)
    status.dataset.frames = String(frames)
    status.dataset.version = String(engine.snapshot().version)
    status.dataset.demand = String(renderer.frame?.needsFrame() ?? false)
  }
  const off = engine.onLifecycle('render:after', () => {
    frames++
    expose()
  })
  root.append(enable, change, finish, status)
  host.append(root)
  expose()
  return () => {
    off()
    enable.removeEventListener('click', toggle)
    change.removeEventListener('click', recolor)
    finish.removeEventListener('click', complete)
    root.remove()
  }
}
