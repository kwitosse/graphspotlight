/**
 * Presentation frame around a detached Graphora bitmap export: a title, an
 * explanatory legend and a source line drawn outside the graph image.
 *
 * This is an application-level presentation scope. The graph pixels are the
 * renderer's own `exportImage()` output, drawn unscaled or scaled down only;
 * the frame never re-renders, recolors or moves graph content, and it never
 * changes the live camera, selection or source.
 */
export interface ExportFrameLegendEntry {
  readonly label: string
  readonly color: string
  /** Matches how the item is drawn in the graph. */
  readonly shape: 'circle' | 'square' | 'line' | 'arrow'
}

export interface ExportFrameOptions {
  /** PNG data URL from `renderer.exportImage()`. */
  readonly image: string
  /** Device-pixel ratio the graph image was exported with. */
  readonly pixelRatio: number
  readonly title: string
  readonly subtitle?: string
  readonly legend: readonly ExportFrameLegendEntry[]
  /** Content, revision and source statement printed in the footer. */
  readonly source: string
  /** Colors taken from the same theme as the exported graph. */
  readonly colors: Readonly<{ page: string; text: string; muted: string }>
  /**
   * Fixed CSS-pixel output size (for example 1200×630 for a social card).
   * Omitted: the frame grows around the graph image.
   */
  readonly size?: Readonly<{ width: number; height: number }>
}

export interface ExportFrame {
  readonly dataUrl: string
  readonly width: number
  readonly height: number
  /** Scale applied to the graph image (1 = unscaled, < 1 = reduced to fit). */
  readonly graphScale: number
}

const PAD = 32,
  TITLE = 26,
  SUBTITLE = 15,
  BODY = 14,
  GAP = 16

export async function frameGraphImage(
  options: ExportFrameOptions
): Promise<ExportFrame> {
  const graph = new Image()
  graph.src = options.image
  await graph.decode()
  const ratio = options.pixelRatio
  const graphWidth = graph.naturalWidth / ratio,
    graphHeight = graph.naturalHeight / ratio
  const measure = document.createElement('canvas').getContext('2d')!
  const font = (size: number, weight = 400) =>
    `${weight} ${size}px Inter, ui-sans-serif, system-ui, sans-serif`
  const header = TITLE + 8 + (options.subtitle ? SUBTITLE + 6 : 0) + GAP
  // Legend wraps into rows that fit the available width.
  const legendItems = options.legend.map((entry) => {
    measure.font = font(BODY)
    return { entry, width: 22 + measure.measureText(entry.label).width + 20 }
  })
  const contentWidth = Math.max(
    options.size ? options.size.width - 2 * PAD : graphWidth,
    320
  )
  const rows: (typeof legendItems)[] = [[]]
  let rowWidth = 0
  for (const item of legendItems) {
    if (rowWidth + item.width > contentWidth && rows.at(-1)!.length) {
      rows.push([])
      rowWidth = 0
    }
    rows.at(-1)!.push(item)
    rowWidth += item.width
  }
  const footer =
    GAP + (legendItems.length ? rows.length * (BODY + 10) : 0) + BODY + 6
  const width = options.size?.width ?? Math.ceil(contentWidth + 2 * PAD)
  const height =
    options.size?.height ?? Math.ceil(PAD + header + graphHeight + footer + PAD)
  const available = {
    width: width - 2 * PAD,
    height: height - 2 * PAD - header - footer
  }
  if (available.width < 80 || available.height < 80)
    throw new Error('Export frame is too small for the graph image.')
  const graphScale = Math.min(
    1,
    available.width / graphWidth,
    available.height / graphHeight
  )
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * ratio)
  canvas.height = Math.round(height * ratio)
  const context = canvas.getContext('2d')
  if (!context)
    throw new Error('Canvas 2D is unavailable for the export frame.')
  context.scale(ratio, ratio)
  context.fillStyle = options.colors.page
  context.fillRect(0, 0, width, height)
  context.textBaseline = 'alphabetic'
  context.fillStyle = options.colors.text
  context.font = font(TITLE, 700)
  context.fillText(options.title, PAD, PAD + TITLE, width - 2 * PAD)
  if (options.subtitle) {
    context.fillStyle = options.colors.muted
    context.font = font(SUBTITLE)
    context.fillText(
      options.subtitle,
      PAD,
      PAD + TITLE + 8 + SUBTITLE,
      width - 2 * PAD
    )
  }
  const drawnWidth = graphWidth * graphScale,
    drawnHeight = graphHeight * graphScale
  context.imageSmoothingQuality = 'high'
  context.drawImage(
    graph,
    PAD + (available.width - drawnWidth) / 2,
    PAD + header + (available.height - drawnHeight) / 2,
    drawnWidth,
    drawnHeight
  )
  let y = height - PAD - footer + GAP + BODY
  context.font = font(BODY)
  for (const row of legendItems.length ? rows : []) {
    let x = PAD
    for (const { entry, width: itemWidth } of row) {
      drawSymbol(context, entry, x, y - BODY / 2 + 1)
      context.fillStyle = options.colors.text
      context.fillText(entry.label, x + 22, y)
      x += itemWidth
    }
    y += BODY + 10
  }
  context.fillStyle = options.colors.muted
  context.fillText(options.source, PAD, y, width - 2 * PAD)
  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: canvas.width,
    height: canvas.height,
    graphScale
  }
}

function drawSymbol(
  context: CanvasRenderingContext2D,
  entry: ExportFrameLegendEntry,
  x: number,
  y: number
): void {
  context.fillStyle = entry.color
  context.strokeStyle = entry.color
  context.lineWidth = 2.5
  context.beginPath()
  if (entry.shape === 'circle') {
    context.arc(x + 7, y, 7, 0, 2 * Math.PI)
    context.fill()
  } else if (entry.shape === 'square') context.fillRect(x, y - 7, 14, 14)
  else {
    context.moveTo(x, y)
    context.lineTo(x + 14, y)
    context.stroke()
    if (entry.shape === 'arrow') {
      context.beginPath()
      context.moveTo(x + 16, y)
      context.lineTo(x + 10, y - 4)
      context.lineTo(x + 10, y + 4)
      context.closePath()
      context.fill()
    }
  }
}
