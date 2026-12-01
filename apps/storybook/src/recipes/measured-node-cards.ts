import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createHtmlNodeLayer,
  type HtmlNodeCardContext,
  type HtmlNodeMeasurementHost,
  type HtmlNodeResizeObserver
} from '@graphspotlight/renderer'

export type CardsAction =
  'rename' | 'zoom out' | 'zoom in' | 'remove cards' | 'mount cards' | 'inspect'

type Meta = { kind: 'service' | 'annotation'; title?: string }
export function mountMeasuredNodeCards(
  host: HTMLElement,
  publish: (data: unknown) => void
) {
  const view = host.ownerDocument.defaultView
  if (!view) throw new Error('The graph requires a browser window.')
  const browserWindow = view
  const renderer = new CanvasGraphRenderer<Meta>()
  const engine = createGraphEngine({
    renderer,
    graph: {
      nodes: [
        {
          id: 'gateway',
          label: 'Gateway',
          data: { kind: 'service' },
          position: { x: -85, y: 0 }
        },
        {
          id: 'storage',
          label: 'Storage',
          data: { kind: 'service' },
          position: { x: 100, y: 0 }
        },
        {
          id: 'note',
          label: 'Documentation',
          data: { kind: 'annotation' },
          position: { x: 0, y: 80 }
        }
      ],
      edges: [{ id: 'writes', source: 'gateway', target: 'storage' }]
    }
  })
  let cleanups = 0
  let abortedEpochs = 0
  let observerStarts = 0
  let disconnects = 0
  let measurementsAccepted = 0
  let clears = 0
  let unchangedUpdates = 0
  const measurements: HtmlNodeMeasurementHost = {
    getNodeMeasurements: () => engine.getNodeMeasurements(),

    updateNodeMeasurements(rows, options) {
      const validated = rows.map(({ id, width, height }) => ({
        id,
        width,
        height
      }))
      const accepted = engine.updateNodeMeasurements(validated, {
        owner: options?.owner,
        claim: options?.claim,
        expectedSourceVersion: options?.expectedSourceVersion,
        expectedView: options?.expectedView
      })
      if (accepted) measurementsAccepted++
      return accepted
    },
    clearNodeMeasurements(ids, options) {
      clears += ids?.length ?? 0
      return engine.clearNodeMeasurements(ids, { owner: options?.owner })
    }
  }

  function makeObserver(callback: () => void): HtmlNodeResizeObserver {
    const resize = new ResizeObserver(callback)
    return {
      observe(element) {
        observerStarts++
        resize.observe(element)
      },
      disconnect() {
        disconnects++
        resize.disconnect()
      }
    }
  }

  function install() {
    return renderer.addLayer(
      createHtmlNodeLayer<Meta>({
        id: 'measured-service-cards',
        label: 'Measured service cards',
        minZoom: 0.7,
        overscan: 24,
        maxMounted: 2,
        maxCardSize: { width: 235, height: 100 },
        estimatedSize: { width: 125, height: 42 },
        measurements,
        resizeObserver: makeObserver,
        shouldRender: (node) => node.data?.kind === 'service',
        mountCard(content, initial) {
          const text = content.ownerDocument.createElement('strong')
          text.style.display = 'block'
          text.style.whiteSpace = 'nowrap'
          text.style.padding = '10px 12px'
          text.style.color = '#142b49'
          content.append(text)
          let lastLabel: string | undefined
          let changed = false
          function update(context: HtmlNodeCardContext<Meta>) {
            const label =
              context.node.data?.title ??
              context.node.label ??
              String(context.node.id)
            changed = lastLabel !== label
            if (!changed) {
              unchangedUpdates++
              return
            }
            lastLabel = label
            text.textContent = label
            const { signal, snapshot } = context
            signal.addEventListener('abort', () => abortedEpochs++, {
              once: true
            })
            queueMicrotask(() => {
              if (!signal.aborted && context.isCurrent()) {
                text.title = 'Graph revision ' + String(snapshot.sourceVersion)
                context.invalidate()
              }
            })
          }
          initial.onCleanup(() => cleanups++)
          update(initial)
          return { update, shouldMeasureAfterUpdate: () => changed }
        }
      })
    )
  }

  engine.mount(host)
  let layer = install()
  let frame: number | undefined
  let renamed = false
  function report(action: string) {
    if (frame !== undefined) browserWindow.cancelAnimationFrame(frame)
    frame = browserWindow.requestAnimationFrame(() => {
      frame = undefined
      engine.render()
      const bitmap = renderer.exportImage({ scope: 'viewport', pixelRatio: 1 })
      publish({
        action,
        mounted: host.querySelectorAll('strong').length,
        measurements: measurements
          .getNodeMeasurements()
          .map(({ id, width, height }) => ({ id, width, height })),
        cleanups,
        abortedEpochs,
        observerStarts,
        disconnects,
        measurementsAccepted,
        clears,
        unchangedUpdates,
        omittedFromBitmap: bitmap.omittedLayerIds ?? []
      })
    })
  }
  report('ready')
  return {
    update(action: CardsAction) {
      switch (action) {
        case 'rename':
          renamed = !renamed
          engine.store.updateNodeData('gateway', {
            kind: 'service',
            title: renamed ? 'Public request gateway' : 'Gateway'
          })
          break
        case 'zoom out':
        case 'zoom in':
          engine.setViewport({ zoom: action === 'zoom out' ? 0.59 : 1 })
          break
        case 'remove cards':
          layer.dispose()
          break
        case 'mount cards':
          if (layer.disposed) layer = install()
          break
      }
      report(action)
    },
    destroy() {
      if (frame !== undefined) browserWindow.cancelAnimationFrame(frame)
      engine.destroy()
    }
  }
}
