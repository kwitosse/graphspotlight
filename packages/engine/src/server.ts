/**
 * Pictures of a graph without a browser, for example on a server.
 *
 * @packageDocumentation
 */
import type { RawGraphInput } from '@graphspotlight/core'
import {
  CanvasGraphRenderer,
  createViewport,
  type CanvasGraphRendererOptions,
  type GraphImageExport,
  type GraphImageExportOptions,
  type GraphLayer,
  type GraphLayerHandle,
  type GraphSvgExport,
  type GraphSvgExportOptions,
  type RenderThemeInput,
  type ViewportPartial
} from '@graphspotlight/renderer'
import { setCanvasTools } from '@graphspotlight/renderer/internal'

import type {
  GraphEngineLayoutOptions,
  GraphEngineOptions
} from './engine-options.js'
import { createGraphEngine, type GraphEngine } from './graph-engine.js'
import { frameInitialGraph, startInitialLayout } from './initial-layout.js'
import {
  FontRuler,
  loadFonts,
  type GraphServerFont,
  type GraphServerTextMeasure,
  type LoadedFont
} from './server/font-ruler.js'
import {
  createServerImages,
  type GraphServerImageLoader
} from './server/images.js'
import {
  createDrawingSurface,
  createMeasuringSurface,
  type GraphServerCanvas
} from './server/surface.js'
import {
  createGraphStructure,
  type GraphStructureOptions
} from './structure.js'

export type {
  GraphServerCanvas,
  GraphServerFont,
  GraphServerImageLoader,
  GraphServerTextMeasure
}
export type { GraphServerTextStyle } from './server/font-ruler.js'

/** What the picture shows. The names are those of the `Graph` component. */
export interface GraphPictureOptions<NodeData = unknown, EdgeData = unknown>
  extends
    Pick<
      GraphEngineOptions<NodeData, EdgeData>,
      | 'theme'
      | 'styleRules'
      | 'additionalLabels'
      | 'edgeAnchors'
      | 'interaction'
      | 'interactionStyles'
      | 'interactionStyleMode'
      | 'displayDetail'
      | 'pinnedNodeIds'
      | 'viewProjection'
      | 'viewEdgeAggregation'
    >,
    Pick<
      CanvasGraphRendererOptions<NodeData, EdgeData>,
      'labels' | 'visuals' | 'crossings' | 'worldEdgeStroke'
    >,
    Pick<
      GraphStructureOptions<NodeData, EdgeData>,
      | 'groups'
      | 'collapsedGroupIds'
      | 'groupBackground'
      | 'collapsible'
      | 'collapsedNodeIds'
      | 'viewFilters'
    > {
  readonly graph: RawGraphInput<NodeData, EdgeData>
  /**
   * Places the nodes. Omitted: the automatic layout, unless the nodes have
   * positions. `null` never runs a layout.
   */
  readonly layout?: GraphEngineOptions<NodeData, EdgeData>['layout'] | null
  readonly layoutOptions?: Omit<GraphEngineLayoutOptions, 'animate' | 'nodeIds'>
  /** Width of the view in CSS pixels. Defaults to 800. */
  readonly width?: number
  /** Height of the view in CSS pixels. Defaults to 600. */
  readonly height?: number
  /** The camera. Omitted: the whole graph is in view. */
  readonly viewport?: Pick<ViewportPartial, 'center' | 'zoom'>
  /**
   * Cuts off the empty sides, so that the picture is as large as the graph in
   * the view. `padding` is the room that stays around it. Defaults to false.
   */
  readonly trim?: boolean
  /** Room around the picture in CSS pixels. Defaults to 0, with `trim` to 16. */
  readonly padding?: number
  /**
   * Draws more than nodes and edges, for example outlines or a heat map. HTML
   * layers need a browser and are listed in `omittedLayerIds`.
   */
  readonly layers?: (
    engine: GraphEngine<NodeData, EdgeData>
  ) => readonly GraphLayer<NodeData, EdgeData>[]
  /**
   * Font files for the text. The first one is the font of the labels unless the
   * theme names another. Pass them on servers, which often have no fonts.
   */
  readonly fonts?: readonly GraphServerFont[]
  /**
   * Loads node images. Without it, only `data:` URLs work, because an address in
   * the data could point into the network of the server.
   */
  readonly loadImage?: GraphServerImageLoader
  /** Stops the work, for example `AbortSignal.timeout(10_000)`. */
  readonly signal?: AbortSignal
}

export interface GraphSvgPictureOptions<NodeData = unknown, EdgeData = unknown>
  extends
    GraphPictureOptions<NodeData, EdgeData>,
    Pick<
      GraphSvgExportOptions,
      | 'unsupportedVisuals'
      | 'maxElements'
      | 'maxBytes'
      | 'maxDimension'
      | 'maxPixels'
      | 'maxRasterPixels'
    > {
  /**
   * The module `@napi-rs/canvas`. An SVG needs it only for node images and for
   * custom visuals without an `svg` hook.
   */
  readonly canvas?: GraphServerCanvas
  /**
   * Returns text widths, if you have them from elsewhere. Omitted: they come
   * from `fonts`, or are those of Helvetica, Times or Courier.
   */
  readonly measureText?: GraphServerTextMeasure
}

export interface GraphImagePictureOptions<
  NodeData = unknown,
  EdgeData = unknown
>
  extends
    GraphPictureOptions<NodeData, EdgeData>,
    Pick<
      GraphImageExportOptions,
      'type' | 'quality' | 'maxDimension' | 'maxPixels'
    > {
  /** The module `@napi-rs/canvas`: `await import('@napi-rs/canvas')`. */
  readonly canvas: GraphServerCanvas
  /** Pixels per CSS pixel. Defaults to 2, which is sharp on dense screens. */
  readonly pixelRatio?: number
}

/** What a picture could not show. */
export interface GraphPictureGaps {
  /** Ids of HTML layers and of layers without a drawing for this format. */
  readonly omittedLayerIds: readonly string[]
  /** URLs of node images that were not loaded. */
  readonly missingImages: readonly string[]
  /**
   * Characters that none of the `fonts` has. The picture shows them only if the
   * machine that draws the text has a font for them. Empty without `fonts`.
   */
  readonly missingCharacters: string
}

export interface GraphSvgPicture
  extends Omit<GraphSvgExport, 'omittedLayerIds'>, GraphPictureGaps {}

export interface GraphImagePicture
  extends Omit<GraphImageExport, 'omittedLayerIds'>, GraphPictureGaps {
  /** The contents of the image file. */
  readonly data: Uint8Array<ArrayBuffer>
}

/** Lists HTML layers instead of mounting them. */
class PictureRenderer<NodeData, EdgeData> extends CanvasGraphRenderer<
  NodeData,
  EdgeData
> {
  readonly htmlLayers: string[] = []

  override addLayer(
    layer: GraphLayer<NodeData, EdgeData>,
    options?: { readonly enabled?: boolean }
  ): GraphLayerHandle {
    if (layer.type === 'html' && options?.enabled !== false)
      this.htmlLayers.push(layer.id)
    return super.addLayer(
      layer,
      layer.type === 'html' ? { enabled: false } : options
    )
  }
}

/** Text is measured with the fonts of one picture at a time. */
let last: Promise<unknown> = Promise.resolve()

function inTurn<Result>(run: () => Promise<Result>): Promise<Result> {
  const result = last.then(run)
  last = result.catch(() => undefined)
  return result
}

function pictureTheme(
  theme: RenderThemeInput | undefined,
  fonts: readonly LoadedFont[]
): RenderThemeInput | undefined {
  const family = fonts[0]?.family
  if (!family || theme?.label?.fontFamily) return theme
  return {
    ...theme,
    label: {
      ...theme?.label,
      fontFamily: `${JSON.stringify(family)}, sans-serif`
    }
  }
}

function rejectWhenAborted(signal: AbortSignal | undefined): {
  readonly aborted: Promise<never>
  readonly stop: () => void
} {
  let stop = () => {}
  const aborted = new Promise<never>((_, reject) => {
    if (!signal) return
    const abort = () => reject(signal.reason)
    if (signal.aborted) return abort()
    signal.addEventListener('abort', abort, { once: true })
    stop = () => signal.removeEventListener('abort', abort)
  })
  aborted.catch(() => undefined)
  return { aborted, stop }
}

interface PictureTools {
  readonly canvas?: GraphServerCanvas
  readonly measureText?: GraphServerTextMeasure
}

async function draw<NodeData, EdgeData, Result extends object>(
  options: GraphPictureOptions<NodeData, EdgeData>,
  { canvas, measureText }: PictureTools,
  exportPicture: (
    renderer: PictureRenderer<NodeData, EdgeData>,
    area: Pick<GraphImageExportOptions, 'scope' | 'padding'>
  ) => Result & { readonly omittedLayerIds?: readonly string[] }
): Promise<Result & GraphPictureGaps> {
  const { width = 800, height = 600, signal } = options
  const { aborted, stop } = rejectWhenAborted(signal)
  const orAborted = <Value>(work: Promise<Value> | Value) =>
    Promise.race([aborted, work])
  // Ends in reverse order, whatever has started by then.
  const cleanups: (() => void)[] = [stop]
  try {
    signal?.throwIfAborted()
    const fonts = await orAborted(loadFonts(options.fonts ?? []))
    const ruler = new FontRuler(fonts, measureText)
    const surface = canvas
      ? createDrawingSurface({ width, height }, canvas, fonts, ruler)
      : createMeasuringSurface({ width, height }, ruler)
    cleanups.push(() => surface.dispose())
    setCanvasTools(surface.tools)
    cleanups.push(() => setCanvasTools(null))

    const images = createServerImages(canvas, options.loadImage)
    cleanups.push(() => images.cache.dispose())
    const renderer = new PictureRenderer<NodeData, EdgeData>({
      // A slow machine must not leave out names.
      labels: { maxPlacementMs: 2000, ...options.labels },
      visuals: options.visuals,
      crossings: options.crossings,
      worldEdgeStroke: options.worldEdgeStroke,
      images: images.cache,
      interactionFadeMs: 0,
      pixelRatio: () => 1
    })
    const structure = createGraphStructure<NodeData, EdgeData>({
      onChange() {},
      onCollapsedGroupsChange() {},
      onCollapsedNodesChange() {},
      onError(error) {
        throw error
      }
    })
    const engine = createGraphEngine<NodeData, EdgeData>({
      graph: options.graph,
      renderer,
      layout: options.layout ?? undefined,
      viewport: createViewport({ ...options.viewport, width, height }),
      theme: pictureTheme(options.theme, fonts),
      styleRules: options.styleRules,
      additionalLabels: options.additionalLabels,
      edgeAnchors: options.edgeAnchors,
      interaction: options.interaction,
      interactionStyles: options.interactionStyles,
      interactionStyleMode: options.interactionStyleMode,
      displayDetail: options.displayDetail,
      pinnedNodeIds: options.pinnedNodeIds,
      viewProjection: options.viewProjection,
      viewEdgeAggregation: options.viewEdgeAggregation,
      ...structure.update({ ...options, collapseControls: false }),
      // The picture is drawn once, when everything is in place.
      renderScheduler: { schedule: () => 0, cancel() {} },
      resizeObserverFactory: null
    })
    cleanups.push(() => engine.destroy())
    engine.mount(surface.container)
    structure.mount(engine, renderer)
    for (const layer of options.layers?.(engine) ?? []) renderer.addLayer(layer)

    await orAborted(arrange(engine, options))
    do engine.render()
    while (await orAborted(images.settle()))

    const { trim = false } = options
    const picture = exportPicture(renderer, {
      scope: trim ? 'graph' : 'viewport',
      padding: options.padding ?? (trim ? 16 : 0)
    })
    return {
      ...picture,
      omittedLayerIds: [
        ...renderer.htmlLayers,
        ...(picture.omittedLayerIds ?? [])
      ],
      missingImages: [...images.missing],
      missingCharacters: [...ruler.missing].join('')
    }
  } finally {
    for (const cleanup of cleanups.reverse()) cleanup()
  }
}

async function arrange<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  options: GraphPictureOptions<NodeData, EdgeData>
): Promise<void> {
  const { layout, layoutOptions, viewport } = options
  const fitToView = viewport ? false : layoutOptions?.fitToView
  if (layout) {
    await engine.runLayout({
      ...layoutOptions,
      fitToView: fitToView ?? true
    })
    return
  }
  const job =
    layout === undefined &&
    startInitialLayout(engine, {
      ...layoutOptions,
      ...(fitToView !== undefined && { fitToView })
    })
  if (job) await job.finished
  else if (!viewport) frameInitialGraph(engine, { fitToView })
}

/**
 * Draws a graph as SVG without a browser, for example in Node.js. It takes the
 * options of the `Graph` component and gives the same picture. No other package
 * is needed.
 *
 * Pictures are made one after the other.
 */
export function renderGraphToSvg<NodeData = unknown, EdgeData = unknown>(
  options: GraphSvgPictureOptions<NodeData, EdgeData>
): Promise<GraphSvgPicture> {
  if (options.unsupportedVisuals === 'raster' && !options.canvas)
    return Promise.reject(
      new TypeError(
        "unsupportedVisuals: 'raster' needs the canvas option on a server."
      )
    )
  return inTurn(() =>
    draw(options, options, (renderer, area) =>
      renderer.exportSvg({
        ...area,
        unsupportedVisuals:
          options.unsupportedVisuals ?? (options.canvas ? 'raster' : 'omit'),
        maxElements: options.maxElements,
        maxBytes: options.maxBytes,
        maxDimension: options.maxDimension,
        maxPixels: options.maxPixels,
        maxRasterPixels: options.maxRasterPixels
      })
    )
  )
}

/**
 * Draws a graph as PNG, JPEG or WebP without a browser. It needs the package
 * `@napi-rs/canvas`, which you install and pass as `canvas`.
 *
 * Pictures are made one after the other.
 */
export function renderGraphToImage<NodeData = unknown, EdgeData = unknown>(
  options: GraphImagePictureOptions<NodeData, EdgeData>
): Promise<GraphImagePicture> {
  const { canvas } = options
  if (typeof canvas?.createCanvas !== 'function')
    return Promise.reject(
      new TypeError(
        "Pass the module @napi-rs/canvas: canvas: await import('@napi-rs/canvas')."
      )
    )
  return inTurn(() =>
    draw(options, { canvas }, (renderer, area) => {
      const image = renderer.exportImage({
        ...area,
        pixelRatio: options.pixelRatio ?? 2,
        type: options.type,
        quality: options.quality,
        maxDimension: options.maxDimension,
        maxPixels: options.maxPixels
      })
      const encoded = atob(image.dataUrl.slice(image.dataUrl.indexOf(',') + 1))
      return {
        ...image,
        data: Uint8Array.from(encoded, (character) => character.charCodeAt(0))
      }
    })
  )
}
