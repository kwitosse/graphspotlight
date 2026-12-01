import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createCanvasImageCache,
  createCanvasImageVisual,
  createCanvasMeterVisual,
  createColorStyleScale,
  createEdgeOverlayLayer,
  withCanvasNodeBadge,
  worldToScreen,
  type CanvasGraphLayer,
  type CanvasMeterVisualOptions,
  type CanvasNodeBadgeOptions,
  type CanvasVisualExportStatus,
  type ColorScaleOptions,
  type EdgeOverlayContent,
  type EdgeOverlayVisual,
  type HtmlGraphLayer,
  type GraphLayerMountContext,
  type CanvasImageState,
  type CanvasNodeVisual,
  type GraphSvgPaint,
  type LoadedCanvasImage
} from '@graphspotlight/renderer'

function imageStatus(state: CanvasImageState) {
  if (state.status === 'error')
    return {
      status: state.status,
      exportReady: state.exportReady,
      url: state.url,
      error: state.error.message
    }
  if (state.status === 'disposed') {
    const closed: CanvasImageState = {
      status: state.status,
      exportReady: state.exportReady,
      url: state.url
    }
    return closed
  }
  return {
    status: state.status,
    exportReady: state.exportReady,
    dimensions:
      state.status === 'ready'
        ? { width: state.width, height: state.height }
        : undefined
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
  let loaded: LoadedCanvasImage | undefined
  let overlayReleased = 0
  let layerAborted = 0
  let layerCleanups = 0
  const retiredLayers: string[] = []
  let overlayUpdates = 0
  let svgBadge = false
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
      const result: LoadedCanvasImage = {
        source: sprite,
        width: sprite.width,
        height: sprite.height,
        exportReady: true,
        dispose() {
          releases++
          if (loaded === result) loaded = undefined
        }
      }
      loaded = result
      return { ...result, dispose: () => result.dispose?.() }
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
  const label: EdgeOverlayVisual = {
    kind: 'html',
    anchor: 0.46,
    interactive: false,
    mount(root, context) {
      root.textContent = 'Live link: ' + String(context.edge.id)
      const content: EdgeOverlayContent = {
        update(info) {
          overlayUpdates++
          root.dataset.geometry = info.geometry.kind
        },
        dispose() {
          overlayReleased++
          root.textContent = ''
        }
      }
      return content
    }
  }
  const marker: EdgeOverlayVisual = {
    kind: 'svg',
    mount(root) {
      const caption = root.ownerDocument.createElementNS(
        'http://www.w3.org/2000/svg',
        'text'
      )
      caption.setAttribute('y', '10')
      caption.setAttribute('aria-label', 'SVG link annotation')
      caption.textContent = 'Vector link'
      root.append(caption)
    }
  }
  const liveOverlay = createEdgeOverlayLayer({
    id: 'live-traffic-label',
    overlay: label,
    override: (edge) => (svgBadge && edge.id === 'link' ? marker : undefined)
  })
  const trackedOverlay: HtmlGraphLayer = {
    ...liveOverlay,
    dispose() {
      retiredLayers.push('HTML traffic label')
    },
    update(snapshot, context) {
      liveOverlay.update?.(snapshot, context)
    },
    mount(root: HTMLElement, context: GraphLayerMountContext) {
      context.onCleanup(() => {
        layerCleanups++
      })
      context.signal.addEventListener(
        'abort',
        () => {
          layerAborted++
        },
        { once: true }
      )
      return liveOverlay.mount(root, context)
    }
  }
  const trackedLegend: CanvasGraphLayer = {
    id: 'traffic-layer-legend',
    type: 'canvas',
    coordinates: 'screen',
    draw(context) {
      context.fillStyle = '#324860'
      context.fillRect(10, 10, 16, 6)
    },
    dispose() {
      retiredLayers.push('Canvas legend')
    }
  }
  const overlay = renderer.addLayer(trackedOverlay, { enabled: false })
  const legend = renderer.addLayer(trackedLegend, { enabled: false })
  engine.mount(host)
  let active = true
  function refresh(action: string, result?: unknown) {
    if (!active) return
    engine.render()
    const state = spriteAsset.getState()
    const ready = state.status === 'ready'
    const visualStatus: CanvasVisualExportStatus | undefined =
      image.exportStatus?.()
    const received = loaded && {
      originClean: loaded.exportReady,
      width: loaded.width,
      height: loaded.height,
      local: loaded.source === sprite
    }
    publish({
      action,
      requests,
      releases,
      received,
      overlayReleased,
      layerAborted,
      layerCleanups,
      retiredLayers: [...retiredLayers],
      overlayUpdates,
      liveEntries: cache.size,
      pixels: cache.retainedPixels,
      asset: imageStatus(state),
      shared: imageStatus(secondReference.getState()),
      imageSource:
        ready && state.source === sprite ? 'locally created Canvas' : undefined,
      nativeDecoder: imageStatus(decoded.getState()),
      visualStatus: visualStatus && {
        ...visualStatus,
        assetUrl: visualStatus.assetUrl
      },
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
    showMetric() {
      const options: ColorScaleOptions = {
        domain: [1, 100],
        range: ['#246876', '#8a4939'],
        missing: '#324860',
        transform: 'log'
      }
      const scale = createColorStyleScale(options)
      const measure: CanvasMeterVisualOptions = {
        width: 48,
        height: 14,
        min: 0,
        max: 100,
        value: () => 40,
        trackColor: '#e2e8f0',
        fillColor: scale.map(40)
      }
      const status: CanvasNodeBadgeOptions = {
        x: 18,
        y: -8,
        radius: 8,
        text: 'A',
        fill: '#3a4c86',
        textColor: '#ffffff'
      }
      const meter = withCanvasNodeBadge(
        createCanvasMeterVisual(measure),
        status
      )
      renderer.setVisuals({
        node: (node) => (node.id === 'vector' ? meter : image)
      })
      engine.render()
      renderer.invalidateLabels()
      engine.render()
      const svg = renderer.exportSvg({
        scope: 'graph',
        unsupportedVisuals: 'omit'
      })
      const paints = [
        measure.fillColor,
        measure.trackColor,
        status.fill,
        status.textColor
      ]
      const node = engine.store.getNode('vector')?.position
      const viewport = engine.getViewport()
      const drawing = host.querySelector('canvas')
      const read = drawing?.getContext('2d')
      if (!node || !drawing || !read)
        throw new Error('Painted metric surface unavailable.')
      const origin = worldToScreen(viewport, node)
      const pixelRatio = drawing.width / viewport.width
      const pixel = (x: number, y: number) => {
        const sample = read.getImageData(
          Math.round((origin.x + x * viewport.zoom) * pixelRatio),
          Math.round((origin.y + y * viewport.zoom) * pixelRatio),
          1,
          1
        ).data
        const [red, green, blue] = sample
        return (
          '#' +
          [red, green, blue]
            .map((channel) => channel.toString(16).padStart(2, '0'))
            .join('')
        )
      }
      refresh('drew metric and badge', {
        transform: options.transform,
        legend: scale.legend.map((entry) => entry.kind),
        paints,
        canvas: [pixel(-16, 0), pixel(10, 4), pixel(22, -12)],
        omittedDecoratedNode: svg.omittedVisuals.some(
          ({ ownerId }) => ownerId === 'vector'
        )
      })
    },
    showSvgOverlay(visible: boolean) {
      svgBadge = visible
      if (visible) overlay.enable()
      engine.render()
      refresh(visible ? 'mounted SVG annotation' : 'mounted HTML annotation')
    },
    toggleOverlay(visible: boolean) {
      for (const layer of [overlay, legend]) {
        if (visible) layer.enable()
        else layer.disable()
      }
      engine.render()
      refresh(visible ? 'mounted live label' : 'released live label')
    },
    retireLayers() {
      overlay.dispose()
      legend.dispose()
      refresh('retired both annotation layers')
    },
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
