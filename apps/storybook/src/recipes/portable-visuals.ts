import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createCanvasImageCache,
  createCanvasImageVisual,
  type CanvasImageState,
  type CanvasNodeVisual,
  type GraphSvgPaint,
  type LoadedCanvasImage
} from '@graphspotlight/renderer'

function imageStatus(state: CanvasImageState) {
  return {
    status: state.status,
    exportReady: state.exportReady,
    dimensions:
      state.status === 'ready'
        ? { width: state.width, height: state.height }
        : undefined,
    error: state.status === 'error' ? state.error.message : undefined
  }
}

export function mountPortableVisuals(
  host: HTMLElement,
  publish: (report: unknown) => void
) {
  const sprite = host.ownerDocument.createElement('canvas')
  sprite.width = 32
  sprite.height = 20
  const context = sprite.getContext('2d')
  if (!context) throw new Error('Canvas sprite drawing is unavailable.')
  context.fillStyle = '#4559a8'
  context.fillRect(0, 0, 32, 20)
  context.fillStyle = '#9df1ba'
  context.fillRect(5, 4, 22, 6)
  context.fillRect(5, 14, 5, 3)
  const observerErrors: string[] = []
  let requests = 0
  let releases = 0
  const cache = createCanvasImageCache({
    maxEntries: 2,
    maxImagePixels: 700,
    maxTotalPixels: 1300,
    async load(_url, signal): Promise<LoadedCanvasImage> {
      if (signal.aborted)
        throw new DOMException('Sprite load cancelled', 'AbortError')
      requests++
      if (requests === 1)
        throw new Error('Device sprite unavailable on the first attempt')
      return {
        source: sprite,
        width: sprite.width,
        height: sprite.height,
        exportReady: true,
        dispose() {
          releases++
        }
      }
    },
    onObserverError(error) {
      observerErrors.push(
        error instanceof Error ? error.message : String(error)
      )
      queueMicrotask(() => refresh('observer isolated'))
    }
  })
  const native = createCanvasImageCache({
    rasterize: true,
    maxImagePixels: 700
  })
  const decoded = native.acquire(sprite.toDataURL('image/png'))
  const spriteAsset = cache.acquire('https://assets.invalid/device.png')
  const secondReference = cache.acquire(spriteAsset.url)
  const image = createCanvasImageVisual(spriteAsset, {
    width: 60,
    height: 38,
    fit: 'contain',
    background: '#cfdcf5'
  })
  const glyphPaint: GraphSvgPaint = {
    fill: '#ddd9f4',
    stroke: '#483a7d',
    strokeWidth: 2,
    strokeLineCap: 'round',
    strokeLineJoin: 'round',
    opacity: 0.9,
    fillRule: 'evenodd',
    strokeDash: [4, 2],
    strokeDashOffset: 1
  }
  const emblem: CanvasNodeVisual = {
    bounds: () => ({ minX: -20, minY: -15, maxX: 20, maxY: 15 }),
    draw(context) {
      context.fillStyle = glyphPaint.fill ?? '#ddd9f4'
      context.fillRect(-20, -15, 40, 30)
      context.strokeStyle = glyphPaint.stroke ?? '#483a7d'
      context.lineWidth = glyphPaint.strokeWidth ?? 2
      context.setLineDash([...(glyphPaint.strokeDash ?? [])])
      context.lineDashOffset = glyphPaint.strokeDashOffset ?? 0
      context.strokeRect(-19, -14, 38, 28)
    },
    hitTest(point, { bounds }) {
      return (
        point.x >= bounds.minX &&
        point.x <= bounds.maxX &&
        point.y >= bounds.minY &&
        point.y <= bounds.maxY
      )
    },
    svg: () => [
      {
        type: 'path',
        commands: [
          ['M', -19, -14],
          ['L', 19, -14],
          ['L', 19, 14],
          ['L', -19, 14],
          ['Z']
        ],
        ...glyphPaint
      }
    ]
  }
  const renderer = new CanvasGraphRenderer({
    visuals: { node: (node) => (node.id === 'raster' ? image : emblem) }
  })
  const engine = createGraphEngine({
    renderer,
    graph: {
      nodes: [
        { id: 'raster', label: 'Decoded sprite', position: { x: -95, y: 0 } },
        { id: 'vector', label: 'Vector emblem', position: { x: 95, y: 0 } }
      ],
      edges: [{ id: 'link', source: 'raster', target: 'vector' }]
    },
    theme: { node: { shape: 'square', radius: 44 } }
  })
  engine.mount(host)
  let active = true
  function refresh(action: string, result?: unknown) {
    if (!active) return
    engine.render()
    const state = spriteAsset.getState()
    const ready = state.status === 'ready'
    publish({
      action,
      requests,
      releases,
      liveEntries: cache.size,
      pixels: cache.retainedPixels,
      asset: imageStatus(state),
      shared: imageStatus(secondReference.getState()),
      imageSource:
        ready && state.source === sprite ? 'locally created Canvas' : undefined,
      nativeDecoder: imageStatus(decoded.getState()),
      visualStatus: image.exportStatus?.(),
      observerErrors: [...observerErrors],
      result
    })
  }
  const stop = spriteAsset.subscribe(() => refresh('asset state changed'))
  const stopNative = decoded.subscribe(() => refresh('browser decode changed'))
  const stopBrokenObserver = secondReference.subscribe((state) => {
    if (state.status === 'ready')
      throw new Error('An asset observer was isolated')
  })
  refresh('initial assets')

  return {
    retry() {
      spriteAsset.retry()
      refresh('retrying shared sprite')
    },
    capture(strict: boolean) {
      try {
        const bitmap = renderer.exportImage({
          scope: 'graph',
          assets: strict ? 'error' : 'fallback',
          type: 'image/webp',
          quality: 0.9,
          pixelRatio: 1,
          backgroundColor: '#ffffff'
        })
        refresh('captured bitmap', {
          type: bitmap.type,
          background: bitmap.backgroundColor,
          assetFallbacks: bitmap.assetFallbacks?.map(
            ({ assetUrl, ownerId, ownerType, reason }) => ({
              assetUrl,
              ownerId,
              ownerType,
              reason
            })
          )
        })
      } catch (error) {
        if (!strict) throw error
        refresh(
          'rejected bitmap',
          error instanceof Error ? error.message : String(error)
        )
      }
    },
    svg(includeRaster: boolean) {
      const svg = renderer.exportSvg({
        scope: 'graph',
        scale: 1,
        unsupportedVisuals: includeRaster ? 'raster' : 'omit',
        maxRasterPixels: 6000,
        maxBytes: 300000,
        maxElements: 120
      })
      refresh('captured SVG', {
        width: svg.width,
        height: svg.height,
        containsRasterImages: svg.containsRasterImages,
        omittedVisuals: svg.omittedVisuals.map(({ ownerId, ownerType }) => ({
          ownerId,
          ownerType
        })),
        rasterVisualIds: svg.rasterVisualIds.map(({ ownerId, ownerType }) => ({
          ownerId,
          ownerType
        })),
        dashedVectorRetained: svg.svg.includes('stroke-dasharray="4 2"'),
        safePathLength: svg.svg.length
      })
    },
    closeAssets() {
      stop()
      stopNative()
      stopBrokenObserver()
      secondReference.cancel()
      spriteAsset.dispose()
      decoded.dispose()
      cache.dispose()
      native.dispose()
      refresh('released assets')
    },
    destroy() {
      active = false
      this.closeAssets()
      engine.destroy()
    }
  }
}
