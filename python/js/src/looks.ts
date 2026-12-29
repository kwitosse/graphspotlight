import {
  createActivityRingsVisual,
  createAvatarVisual,
  createBarsVisual,
  createCanvasImageCache,
  createCardVisual,
  createChevronEdgeVisual,
  createCometEdgeVisual,
  createDoubleEdgeVisual,
  createFieldCardVisual,
  createFillLevelVisual,
  createFlowEdgeVisual,
  createGaugeVisual,
  createGradientEdgeVisual,
  createHeatTilesVisual,
  createMetricCardVisual,
  createNeonEdgeVisual,
  createPieVisual,
  createProgressCardVisual,
  createProgressEdgeVisual,
  createProgressRingVisual,
  createPulseVisual,
  createRadarVisual,
  createRailEdgeVisual,
  createRoadEdgeVisual,
  createSparklineVisual,
  createTaperedEdgeVisual,
  createWaveEdgeVisual,
  type CanvasEdgeVisual,
  type CanvasImageAsset,
  type CanvasNodeVisual,
  type RenderNode,
  type VisualPalette
} from '@graphspotlight/renderer'
import type { EdgeData, GraphData, NodeData, Values } from './model'

/** A ready-made look, as Python describes it. */
export interface Look {
  readonly name: string
  readonly options: Values
  /** Options that read `style` of the item. */
  readonly fields: readonly string[]
}

type NodeVisual = CanvasNodeVisual<NodeData, EdgeData>
type EdgeVisual = CanvasEdgeVisual<NodeData, EdgeData>

const NODES = {
  card: createCardVisual,
  metric_card: createMetricCardVisual,
  field_card: createFieldCardVisual,
  progress_card: createProgressCardVisual,
  progress_ring: createProgressRingVisual,
  activity_rings: createActivityRingsVisual,
  pie: createPieVisual,
  gauge: createGaugeVisual,
  bars: createBarsVisual,
  sparkline: createSparklineVisual,
  radar: createRadarVisual,
  fill_level: createFillLevelVisual,
  heat_tiles: createHeatTilesVisual,
  avatar: createAvatarVisual,
  pulse: createPulseVisual
} as unknown as Readonly<Record<string, (options: Values) => NodeVisual>>

const EDGES = {
  gradient: createGradientEdgeVisual,
  flow: createFlowEdgeVisual,
  comet: createCometEdgeVisual,
  tapered: createTaperedEdgeVisual,
  double: createDoubleEdgeVisual,
  road: createRoadEdgeVisual,
  rail: createRailEdgeVisual,
  chevron: createChevronEdgeVisual,
  wave: createWaveEdgeVisual,
  progress: createProgressEdgeVisual,
  neon: createNeonEdgeVisual
} as unknown as Readonly<Record<string, (options: Values) => EdgeVisual>>

const ROW = 20
const CARDS: Readonly<Record<string, readonly [number, number]>> = {
  card: [190, 60],
  metric_card: [190, 88],
  progress_card: [190, 64]
}
/** Small charts need this much room to be readable. */
export const CHART_RADIUS = { default: 28, min: 20, max: 44 }

/** The size of a card, or null for looks that are round. */
export function cardSize(
  look: Look | null | undefined,
  nodes: GraphData['nodes']
): { readonly width: number; readonly height: number } | null {
  if (!look) return null
  if (look.name === 'field_card') {
    // One size for all, so that rows and columns align.
    const rows = Math.max(
      1,
      ...nodes.map(({ style }) => (style?.fields as unknown[])?.length ?? 0)
    )
    return { width: 200, height: Math.round(ROW * (rows + 1.5)) }
  }
  const size = CARDS[look.name]
  return size ? { width: size[0], height: size[1] } : null
}

const reader =
  (name: string) =>
  ({ data }: { data?: { style?: Values } }) =>
    data?.style?.[name]

const readers = ({ options, fields }: Look): Values => ({
  ...options,
  ...Object.fromEntries(fields.map((name) => [name, reader(name)]))
})

export function createNodeLook(
  look: Look,
  palette: VisualPalette,
  color: (node: RenderNode<NodeData>) => string,
  images: Images
): NodeVisual {
  const values = readers(look)
  return NODES[look.name]!({
    palette,
    color,
    ...values,
    // Cards without a value for the rows are cards without rows.
    ...(look.name === 'field_card' && {
      fields: (node: RenderNode<NodeData>) => reader('fields')(node) ?? []
    }),
    ...(/^(pie|bars|radar|sparkline|heat_tiles|activity_rings)$/.test(
      look.name
    ) && {
      values: (node: RenderNode<NodeData>) => reader('values')(node) ?? []
    }),
    ...(look.fields.includes('image') && {
      image: (node: RenderNode<NodeData>) =>
        images.get(reader('image')(node) as string | undefined)
    })
  })
}

export const createEdgeLook = (look: Look): EdgeVisual =>
  EDGES[look.name]!(readers(look))

export type Images = ReturnType<typeof createImages>

/** People without a picture show their initials. */
const MAX_IMAGES = 500

/** Pictures by address. Each one is loaded once. */
export function createImages(changed: () => void) {
  let cache: ReturnType<typeof createCanvasImageCache> | undefined
  const assets = new Map<string, CanvasImageAsset>()
  return {
    get(url: string | undefined): CanvasImageAsset | undefined {
      if (!url) return undefined
      let asset = assets.get(url)
      if (!asset) {
        if (assets.size >= MAX_IMAGES) return undefined
        cache ??= createCanvasImageCache({
          rasterize: true,
          maxEntries: MAX_IMAGES,
          maxTotalPixels: 64_000_000
        })
        asset = cache.acquire(url)
        asset.subscribe(changed)
        assets.set(url, asset)
      }
      return asset
    },
    dispose() {
      for (const asset of assets.values()) asset.dispose()
      cache?.dispose()
    }
  }
}
