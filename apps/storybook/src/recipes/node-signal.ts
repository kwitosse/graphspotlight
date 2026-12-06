import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  type HtmlGraphLayer,
  type ScreenPoint
} from '@graphspotlight/renderer'

export const signalLayerId = 'gateway-message'
export const signalDurationMs = 1800
export const signalMessage = 'Gateway acknowledged the synthetic message.'

type Phase = 'ready' | 'active' | 'expired' | 'cancelled' | 'disposed'

export interface SignalState {
  readonly phase: Phase
  readonly motion: 'pulse' | 'static'
  readonly hovered: string | null
  readonly selection: readonly string[]
  readonly frames: number
}

export function mountNodeSignal(
  host: HTMLElement,
  onState: (state: SignalState) => void
) {
  const doc = host.ownerDocument
  const view = doc.defaultView
  if (!view) throw new Error('The graph needs a browser document.')
  const dark = view.matchMedia('(prefers-color-scheme: dark)').matches
  const motion = view.matchMedia('(prefers-reduced-motion: reduce)')
  const listeners = new AbortController()

  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    renderer,
    graph: {
      nodes: [
        { id: 'gateway', label: 'Gateway', position: { x: -24, y: -14 } },
        { id: 'queue', label: 'Queue', position: { x: 25, y: 1 } },
        { id: 'worker', label: 'Worker', position: { x: 68, y: 64 } }
      ],
      edges: [
        { id: 'message-route', source: 'gateway', target: 'queue' },
        { id: 'work-route', source: 'queue', target: 'worker' }
      ]
    },
    theme: {
      backgroundColor: dark ? '#111827' : '#f8fafc',
      node: {
        shape: 'circle',
        radius: 28,
        fill: dark ? '#374151' : '#e2e8f0',
        stroke: dark ? '#e2e8f0' : '#475569'
      },
      edge: { stroke: dark ? '#cbd5e1' : '#64748b' },
      label: { fill: dark ? '#f8fafc' : '#0f172a' }
    },
    interactionStyles: {
      hover: { node: { fill: dark ? '#155e75' : '#a5f3fc' } },
      selection: {
        node: { stroke: dark ? '#ddd6fe' : '#5b21b6', strokeWidth: 4 }
      }
    }
  })
  engine.mount(host)
  const detach = attachGraphInput(host, engine, renderer, {
    cursorFeedback: true,
    policy: { drag: false }
  })

  let phase: Phase = 'ready'
  let timeout: number | undefined
  let frames = 0
  let outline: HTMLSpanElement | undefined
  let pulse: HTMLSpanElement | undefined
  let animation: Animation | undefined
  let pulseStarted = false

  function publish() {
    const interaction =
      phase === 'disposed' ? null : engine.getInteractionState()
    onState({
      phase,
      motion: animation ? 'pulse' : 'static',
      hovered:
        interaction?.hoveredNodeId == null
          ? null
          : String(interaction.hoveredNodeId),
      selection: interaction?.selectedNodeIds.map(String) ?? [],
      frames
    })
  }

  function stopPulse() {
    if (animation) {
      animation.onfinish = null
      animation.cancel()
      animation = undefined
    }
    pulse?.remove()
    pulse = undefined
  }

  const layer: HtmlGraphLayer = {
    id: signalLayerId,
    type: 'html',
    coordinates: 'screen',
    input: 'pass-through',
    mount(root, { onCleanup }) {
      root.setAttribute('aria-hidden', 'true')
      outline = doc.createElement('span')
      outline.dataset.nodeSignal = ''
      Object.assign(outline.style, {
        position: 'absolute',
        boxSizing: 'border-box',
        border: '2px dashed #ffffff',
        boxShadow: '0 0 0 2px #111827, inset 0 0 0 1px #111827',
        borderRadius: '50%',
        transform: 'translate(-50%, -50%)',
        pointerEvents: 'none',
        display: 'none'
      })
      root.append(outline)

      if (
        !motion.matches &&
        !pulseStarted &&
        typeof outline.animate === 'function'
      ) {
        pulseStarted = true
        pulse = doc.createElement('span')
        Object.assign(pulse.style, {
          position: 'absolute',
          inset: '-5px',
          border: '2px solid #f59e0b',
          borderRadius: '50%'
        })
        outline.append(pulse)
        animation = pulse.animate(
          [
            { opacity: 1, transform: 'scale(1)' },
            { opacity: 0, transform: 'scale(1.16)' }
          ],
          { duration: 420, iterations: 1, easing: 'ease-out', fill: 'forwards' }
        )
        animation.onfinish = () => {
          stopPulse()
          publish()
        }
      }

      onCleanup(() => {
        stopPulse()
        outline = undefined
      })
    },
    update(_root, { snapshot, worldToScreen, viewport }) {
      if (!outline) return
      const node = snapshot.nodes.find(({ id }) => id === 'gateway')
      if (!node?.style.visible || node.style.opacity <= 0) {
        outline.style.display = 'none'
        return
      }
      const at = worldToScreen(node.position)
      // A CSS-pixel gap separates the signal from the normal selection stroke.
      outline.style.display = 'block'
      outline.style.left = at.x + 'px'
      outline.style.top = at.y + 'px'
      outline.style.width = node.size.width * viewport.zoom + 14 + 'px'
      outline.style.height = node.size.height * viewport.zoom + 14 + 'px'
    }
  }
  const signal = renderer.addLayer(layer, { enabled: false })

  const off = engine.onLifecycle('render:after', () => {
    frames++
    publish()
  })

  function clearExpiry() {
    if (timeout !== undefined) view!.clearTimeout(timeout)
    timeout = undefined
  }

  function finish(next: 'expired' | 'cancelled') {
    if (phase !== 'active') return
    phase = next
    clearExpiry()
    signal.disable()
    publish()
  }

  motion.addEventListener(
    'change',
    ({ matches }) => {
      if (matches && phase === 'active') {
        stopPulse()
        publish()
      }
    },
    { signal: listeners.signal }
  )

  doc.addEventListener(
    'visibilitychange',
    () => {
      if (doc.hidden) finish('cancelled')
    },
    { signal: listeners.signal }
  )

  publish()
  return {
    receive() {
      if (phase !== 'ready' || doc.hidden) return
      phase = 'active'
      timeout = view.setTimeout(() => finish('expired'), signalDurationMs)
      signal.enable()
      publish()
    },
    cancel() {
      finish('cancelled')
    },
    zoom(zoom: number) {
      if (phase !== 'disposed') engine.setViewport({ zoom })
    },
    pick(point: ScreenPoint) {
      if (phase !== 'disposed') return engine.pick(point)
    },
    inspectExports() {
      engine.render()
      return {
        png: renderer.exportImage({ scope: 'viewport', pixelRatio: 1 }),
        svg: renderer.exportSvg({ scope: 'viewport' })
      }
    },
    destroy() {
      if (phase === 'disposed') return
      phase = 'disposed'
      clearExpiry()
      listeners.abort()
      off()
      detach()
      signal.dispose()
      engine.destroy()
      renderer.destroy()
      publish()
    }
  }
}
