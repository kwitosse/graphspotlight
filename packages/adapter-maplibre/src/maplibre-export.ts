import type { GraphImageExport, GraphRenderer } from '@graphspotlight/renderer'
import {
  GeoAdapterError,
  type GeoPresentationRevision,
  type MapLibreHost
} from './maplibre-types.js'
import type {
  GeoCompositeExport,
  GeoCompositeExportOptions
} from './maplibre-export-types.js'

export const compositeExportDefaults = Object.freeze({
  timeoutMs: 10_000,
  maxTimeoutMs: 60_000,
  maxDimension: 8192,
  maxPixels: 32_000_000
})

/** Narrow view of adapter internals needed for one capture. */
export interface GeoCompositeContext {
  readonly host: MapLibreHost
  readonly renderer: GraphRenderer<unknown, unknown>
  /** True only while the published overlay matches the current map camera. */
  readonly isCurrent: () => boolean
  readonly revision: () => GeoPresentationRevision | null
  readonly contextLost: () => boolean
  /** Tiles whose native load failed since the last style load. */
  readonly missingTiles: () => number
  /** Status that makes waiting pointless, or null. */
  readonly fatal: () => string | null
  readonly countListener: (delta: 1 | -1) => void
}

export interface PendingComposite {
  cancel(error: GeoAdapterError): void
}

interface ValidOptions {
  attribution: readonly string[] | undefined
  additionalAttribution: readonly string[]
  timeoutMs: number
  maxDimension: number
  maxPixels: number
  signal: AbortSignal | undefined
}

export function compositeOptions(
  value: GeoCompositeExportOptions | undefined
): ValidOptions {
  if (value === undefined) value = {}
  if (value === null || typeof value !== 'object')
    throw new GeoAdapterError(
      'options',
      'Composite export options must be an object.'
    )
  const known = new Set([
    'attribution',
    'additionalAttribution',
    'timeoutMs',
    'maxDimension',
    'maxPixels',
    'signal'
  ])
  for (const key of Object.keys(value))
    if (!known.has(key))
      throw new GeoAdapterError(
        'options',
        `Unknown composite export option ${JSON.stringify(key)}. Allowed: ${[...known].join(', ')}.`
      )
  const positive = (
    input: unknown,
    fallback: number,
    max: number,
    name: string
  ) => {
    if (input === undefined) return fallback
    if (
      typeof input !== 'number' ||
      !Number.isFinite(input) ||
      input < 1 ||
      input > max
    )
      throw new GeoAdapterError('options', `Invalid composite export ${name}.`)
    return Math.floor(input)
  }
  const lines = (input: unknown, name: string): readonly string[] => {
    if (
      !Array.isArray(input) ||
      input.length > 32 ||
      input.some((line) => typeof line !== 'string' || line.length > 512)
    )
      throw new GeoAdapterError(
        'options',
        `Composite ${name} must be at most 32 strings of at most 512 characters.`
      )
    return Object.freeze(
      (input as readonly string[]).map((line) => line.trim()).filter(Boolean)
    )
  }
  const attribution =
    value.attribution === undefined
      ? undefined
      : lines(value.attribution, 'attribution')
  const additionalAttribution =
    value.additionalAttribution === undefined
      ? Object.freeze([])
      : lines(value.additionalAttribution, 'additionalAttribution')
  if (attribution !== undefined && value.additionalAttribution !== undefined)
    throw new GeoAdapterError(
      'options',
      'Use either attribution (replaces style attribution) or additionalAttribution (appended to it), not both.'
    )
  const signal = value.signal
  if (
    signal !== undefined &&
    (signal === null ||
      typeof signal !== 'object' ||
      typeof signal.aborted !== 'boolean' ||
      typeof signal.addEventListener !== 'function')
  )
    throw new GeoAdapterError(
      'options',
      'Composite export signal must be an AbortSignal.'
    )
  return {
    attribution,
    additionalAttribution,
    timeoutMs: positive(
      value.timeoutMs,
      compositeExportDefaults.timeoutMs,
      compositeExportDefaults.maxTimeoutMs,
      'timeoutMs'
    ),
    maxDimension: positive(
      value.maxDimension,
      compositeExportDefaults.maxDimension,
      compositeExportDefaults.maxDimension,
      'maxDimension'
    ),
    maxPixels: positive(
      value.maxPixels,
      compositeExportDefaults.maxPixels,
      compositeExportDefaults.maxPixels,
      'maxPixels'
    ),
    signal
  }
}

/**
 * Lines drawn into the composite. Provider attribution must come from the
 * style or be declared explicitly with `attribution`; app lines from
 * `additionalAttribution` are appended and never replace it.
 */
export function resolveAttribution(
  options: Pick<ValidOptions, 'attribution' | 'additionalAttribution'>,
  host: MapLibreHost
): readonly string[] {
  if (options.attribution !== undefined) return options.attribution
  const styleLines = styleAttribution(host)
  if (styleLines.length === 0)
    throw new GeoAdapterError('options', 'geo-export-attribution-missing')
  return Object.freeze([
    ...styleLines,
    ...options.additionalAttribution.filter(
      (line) => !styleLines.includes(line)
    )
  ])
}

/** Plain text from style source attribution HTML, deduplicated in style order. */
export function styleAttribution(host: MapLibreHost): readonly string[] {
  let style: unknown
  try {
    style = host.getStyle?.()
  } catch {
    return []
  }
  const sources =
    style && typeof style === 'object'
      ? (style as { sources?: unknown }).sources
      : undefined
  if (!sources || typeof sources !== 'object') return []
  const lines: string[] = []
  for (const source of Object.values(sources as Record<string, unknown>)) {
    const raw =
      source && typeof source === 'object'
        ? (source as { attribution?: unknown }).attribution
        : undefined
    if (typeof raw !== 'string') continue
    const text = decodeEntities(withoutTags(raw))
      .replace(/\s+/g, ' ')
      .trim()
    if (text && !lines.includes(text)) lines.push(text)
  }
  return Object.freeze(lines)
}

/** Leaves no "<" behind. A tag that never ends goes as well. */
function withoutTags(html: string): string {
  const [start, ...parts] = html.split('<')
  return parts.reduce((text, part) => {
    const end = part.indexOf('>')
    return end < 0 ? text : text + part.slice(end + 1)
  }, start)
}

function decodeEntities(text: string): string {
  return text
    .replace(/&copy;/g, '©')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
}

/**
 * Waits for a host frame in which style and tiles are loaded and the overlay
 * is current, copies the WebGL buffer inside that `render` event, then adds
 * the overlay bitmap of the same revision and the attribution strip.
 */
export function captureComposite(
  context: GeoCompositeContext,
  options: ValidOptions,
  register: (pending: PendingComposite) => () => void
): Promise<GeoCompositeExport> {
  const { host } = context
  const doc = host.getCanvas().ownerDocument
  const started = now()
  return new Promise<GeoCompositeExport>((resolve, reject) => {
    let settled = false,
      listening = false,
      timer: ReturnType<typeof setTimeout> | null = null
    const onRender = () => {
      if (settled) return
      try {
        attempt()
      } catch (error) {
        fail(error)
      }
    }
    const onIdle = () => {
      if (!settled) host.triggerRepaint()
    }
    const onError = () => {
      fail(
        new GeoAdapterError(
          'state',
          context.missingTiles()
            ? 'geo-export-missing-tiles'
            : 'geo-export-map-error'
        )
      )
    }
    const onAbort = () =>
      fail(new GeoAdapterError('stale', 'geo-export-aborted'))
    const cleanup = () => {
      if (timer !== null) clearTimeout(timer)
      timer = null
      if (listening) {
        listening = false
        for (const [event, listener] of listeners) {
          try {
            Reflect.apply(host.off, host, [event, listener])
          } finally {
            context.countListener(-1)
          }
        }
      }
      options.signal?.removeEventListener('abort', onAbort)
      unregister()
    }
    const fail = (error: unknown) => {
      if (settled) return
      settled = true
      cleanup()
      reject(error)
    }
    const succeed = (value: GeoCompositeExport) => {
      if (settled) return
      settled = true
      cleanup()
      resolve(value)
    }
    const listeners = [
      ['render', onRender],
      ['idle', onIdle],
      ['error', onError]
    ] as const
    const unregister = register({ cancel: fail })
    const attempt = () => {
      if (context.contextLost())
        throw new GeoAdapterError('state', 'geo-export-context-lost')
      if (context.missingTiles())
        throw new GeoAdapterError('state', 'geo-export-missing-tiles')
      const fatal = context.fatal()
      if (fatal) throw new GeoAdapterError('state', `geo-export-${fatal}`)
      if (host.isStyleLoaded() !== true) return
      if (host.areTilesLoaded && host.areTilesLoaded() !== true) return
      if (host.isMoving && host.isMoving() === true) return
      if (!context.isCurrent()) return
      const revision = context.revision()
      if (!revision) return
      // Inside the host render event the WebGL drawing buffer still holds this frame.
      const mapCanvas = host.getCanvas(),
        width = mapCanvas.width,
        height = mapCanvas.height
      if (
        width > options.maxDimension ||
        height > options.maxDimension ||
        width * height > options.maxPixels
      )
        throw new GeoAdapterError('limit', 'geo-export-too-large')
      const output = doc.createElement('canvas')
      output.width = width
      output.height = height
      const ctx = output.getContext('2d')
      if (!ctx)
        throw new GeoAdapterError('unsupported', 'geo-export-no-2d-canvas')
      ctx.drawImage(mapCanvas, 0, 0, width, height)
      if (isBlank(ctx, width, height))
        throw new GeoAdapterError('state', 'geo-export-map-blank')
      const exportImage = context.renderer.exportImage
      if (typeof exportImage !== 'function')
        throw new GeoAdapterError(
          'unsupported',
          'geo-export-renderer-unsupported'
        )
      let overlay: GraphImageExport
      try {
        overlay = Reflect.apply(exportImage, context.renderer, [
          {
            scope: 'viewport',
            padding: 0,
            pixelRatio: revision.pixelRatio,
            backgroundColor: 'rgba(0,0,0,0)',
            maxDimension: options.maxDimension,
            maxPixels: options.maxPixels
          }
        ]) as GraphImageExport
      } catch (cause) {
        throw new GeoAdapterError('unsupported', 'geo-export-overlay-failed', {
          cause
        })
      }
      const center = host.getCenter(),
        camera = Object.freeze({
          longitude: center.lng,
          latitude: center.lat,
          zoom: host.getZoom()
        })
      // The frame is fixed now; stop listening before asynchronous decode.
      const attributionLines = resolveAttribution(options, host)
      const waitMs = now() - started
      settledFrame = true
      detachFrameListeners()
      void decode(doc, overlay.dataUrl).then(
        (image) => {
          if (settled) return
          try {
            ctx.drawImage(image, 0, 0, width, height)
            drawAttribution(
              ctx,
              attributionLines,
              width,
              height,
              revision.pixelRatio
            )
            let dataUrl: string
            try {
              dataUrl = output.toDataURL('image/png')
            } catch (cause) {
              throw new GeoAdapterError('unsupported', 'geo-export-tainted', {
                cause
              })
            }
            if (!dataUrl.startsWith('data:image/png'))
              throw new GeoAdapterError('limit', 'geo-export-encode-failed')
            succeed(
              Object.freeze({
                kind: 'composite' as const,
                type: 'image/png' as const,
                dataUrl,
                width,
                height,
                displayWidth: revision.width,
                displayHeight: revision.height,
                pixelRatio: revision.pixelRatio,
                attribution: attributionLines,
                revision,
                camera,
                ...(overlay.omittedLayerIds?.length
                  ? { omittedLayerIds: overlay.omittedLayerIds }
                  : {}),
                ...(overlay.assetFallbacks?.length
                  ? { assetFallbacks: overlay.assetFallbacks }
                  : {}),
                waitMs
              })
            )
          } catch (error) {
            fail(error)
          }
        },
        (cause) =>
          fail(
            new GeoAdapterError('state', 'geo-export-overlay-decode-failed', {
              cause
            })
          )
      )
    }
    let settledFrame = false
    const detachFrameListeners = () => {
      if (!listening) return
      listening = false
      for (const [event, listener] of listeners) {
        try {
          Reflect.apply(host.off, host, [event, listener])
        } finally {
          context.countListener(-1)
        }
      }
    }
    try {
      if (options.signal?.aborted)
        throw new GeoAdapterError('stale', 'geo-export-aborted')
      options.signal?.addEventListener('abort', onAbort, { once: true })
      listening = true
      for (const [event, listener] of listeners) {
        context.countListener(1)
        Reflect.apply(host.on, host, [event, listener])
      }
      timer = setTimeout(() => {
        if (!settledFrame)
          fail(new GeoAdapterError('state', 'geo-export-timeout'))
      }, options.timeoutMs)
      host.triggerRepaint()
    } catch (error) {
      fail(error)
    }
  })
}

function isBlank(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): boolean {
  // Sample a coarse grid; a buffer read outside its frame is fully transparent.
  const steps = 16
  for (let row = 0; row < steps; row++)
    for (let column = 0; column < steps; column++) {
      const x = Math.min(
          width - 1,
          Math.floor(((column + 0.5) * width) / steps)
        ),
        y = Math.min(height - 1, Math.floor(((row + 0.5) * height) / steps))
      if (ctx.getImageData(x, y, 1, 1).data[3] !== 0) return false
    }
  return true
}

function decode(doc: Document, url: string): Promise<CanvasImageSource> {
  const Image = doc.defaultView?.Image
  if (!Image)
    return Promise.reject(new Error('No Image constructor for overlay decode.'))
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Overlay bitmap did not decode.'))
    image.src = url
  })
}

/** Bottom-right attribution strip, wrapped to the image width. */
export function drawAttribution(
  ctx: CanvasRenderingContext2D,
  lines: readonly string[],
  width: number,
  height: number,
  ratio: number
): void {
  if (!lines.length) return
  const font = 11 * ratio,
    pad = 4 * ratio,
    gap = 3 * ratio,
    maxWidth = Math.max(40 * ratio, width - 2 * pad - 8 * ratio)
  ctx.save()
  ctx.font = `${font}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`
  ctx.textBaseline = 'top'
  const wrapped: string[] = []
  for (const line of lines) {
    let currentLine = ''
    for (const word of line.split(' ')) {
      const candidate = currentLine ? `${currentLine} ${word}` : word
      if (currentLine && ctx.measureText(candidate).width > maxWidth) {
        wrapped.push(currentLine)
        currentLine = word
      } else currentLine = candidate
    }
    if (currentLine) wrapped.push(currentLine)
  }
  const textWidth = Math.min(
      maxWidth,
      Math.max(...wrapped.map((line) => ctx.measureText(line).width))
    ),
    boxWidth = textWidth + 2 * pad,
    boxHeight = wrapped.length * font + (wrapped.length - 1) * gap + 2 * pad,
    x = width - boxWidth,
    y = height - boxHeight
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.fillRect(x, y, boxWidth, boxHeight)
  ctx.fillStyle = '#1f2933'
  wrapped.forEach((line, index) => {
    ctx.fillText(line, x + pad, y + pad + index * (font + gap), maxWidth)
  })
  ctx.restore()
}

function now(): number {
  return typeof performance === 'object' ? performance.now() : Date.now()
}
