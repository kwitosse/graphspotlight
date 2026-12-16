import type { AutomaticLabelOptions } from './canvas-renderer.js'
import type { CanvasNodeVisual } from './custom-visuals.js'
import type { ResolvedTheme } from './contract.js'
import type { CanvasIconKind } from './visual-presets.js'
import {
  resolveRenderTheme,
  resolveInteractionStyles,
  type LabelStyleInput,
  type ResolvedInteractionStyleSet
} from './styles.js'

/** Opt-in Canvas styling. Apply the label policy to the renderer and the appearance to the engine. */
export interface AtlasTheme {
  readonly theme: ResolvedTheme
  readonly interactionStyles: ResolvedInteractionStyleSet
  readonly labels: AutomaticLabelOptions
  /** Prepend these rules to host rules for subordinate edge captions. */
  readonly styleRules: {
    readonly edges: readonly {
      readonly id: string
      readonly appearance: { readonly label: LabelStyleInput }
    }[]
  }
  /** Opt in per circular node. The radius, fill, outline and opacity come from the node. */
  readonly icons: Readonly<Record<CanvasIconKind, CanvasNodeVisual>>
}

/** Paired light and dark tokens for service maps and diagrams. No global or host defaults change. */
export function createAtlasTheme(mode: 'light' | 'dark'): AtlasTheme {
  if (mode !== 'light' && mode !== 'dark')
    throw new TypeError('Atlas mode must be light or dark.')
  const dark = mode === 'dark'
  const paper = dark ? '#101924' : '#fafbfe'
  const ink = dark ? '#eff5ff' : '#182741'
  const caption = dark ? '#bed0e6' : '#445772'
  const blue = dark ? '#91bcff' : '#2855bb'
  const selected = dark ? '#61e5cb' : '#006553'
  const focus = dark ? '#ffd17a' : '#914200'
  const hover = dark ? '#a7ddff' : '#065da1'
  const state = (stroke: string, strokeWidth: number) => ({
    node: { stroke, strokeWidth },
    edge: { stroke, strokeWidth },
    label: { fill: stroke, fontWeight: '700' }
  })
  const theme = resolveRenderTheme({
    backgroundColor: paper,
    node: {
      fill: dark ? '#1c3357' : '#e2edff',
      stroke: blue,
      strokeWidth: 1.75,
      radius: 17
    },
    edge: {
      stroke: dark ? '#8195af' : '#6e809b',
      strokeWidth: 1.5,
      arrow: { size: 8 }
    },
    label: {
      fontSize: 13,
      fontWeight: '600',
      fill: ink,
      backgroundFill: paper,
      backgroundPadding: 1
    }
  })
  const interactionStyles = resolveInteractionStyles({
    dimmed: { label: { fill: caption } },
    highlight: state(dark ? '#c9b6ff' : '#6135a4', 3),
    hover: state(hover, 2.5),
    focus: {
      ...state(focus, 4),
      label: {
        ...state(focus, 4).label,
        backgroundStroke: focus,
        backgroundStrokeWidth: 2,
        backgroundPadding: 2
      }
    },
    selection: {
      ...state(selected, 3.25),
      label: {
        backgroundFill: selected,
        fill: paper,
        fontWeight: '700',
        backgroundPadding: 2
      }
    },
    drag: { node: { stroke: focus, strokeWidth: 3, opacity: 1 } }
  })
  return {
    theme,
    interactionStyles,
    labels: {
      avoidNodeOverlap: true,
      minZoom: 0.55,
      edgeMinZoom: 0.95,
      collisionPadding: 2,
      edgeLabelGap: 9,
      nodeGap: 8,
      haloWidth: 0
    },
    styleRules: {
      edges: [
        {
          id: 'atlas-caption',
          appearance: {
            label: {
              fill: caption,
              fontSize: 12,
              fontWeight: '400',
              backgroundPadding: 1
            }
          }
        }
      ]
    },
    icons: {
      server: icon('server'),
      document: icon('document'),
      image: icon('image')
    }
  }
}

// Glyphs share a 32-unit grid and the same contours in Canvas and SVG.
const glyphs: Record<
  CanvasIconKind,
  readonly (readonly (readonly [number, number])[])[]
> = {
  server: [
    [
      [-8, -7],
      [8, -7],
      [8, -1.5],
      [-8, -1.5],
      [-8, -7]
    ],
    [
      [-8, 1.5],
      [8, 1.5],
      [8, 7],
      [-8, 7],
      [-8, 1.5]
    ],
    [
      [-5, -4.25],
      [-4, -4.25]
    ],
    [
      [-5, 4.25],
      [-4, 4.25]
    ]
  ],
  document: [
    [
      [-6, -8],
      [2, -8],
      [6, -4],
      [6, 8],
      [-6, 8],
      [-6, -8]
    ],
    [
      [2, -8],
      [2, -4],
      [6, -4]
    ],
    [
      [-3, 0],
      [3, 0]
    ],
    [
      [-3, 4],
      [1, 4]
    ]
  ],
  image: [
    [
      [-8, -7],
      [8, -7],
      [8, 7],
      [-8, 7],
      [-8, -7]
    ],
    [
      [-8, 4],
      [-3, -1],
      [1, 3],
      [4, 0],
      [8, 4]
    ],
    [
      [3, -4],
      [3.5, -4]
    ]
  ]
}

function icon(kind: CanvasIconKind): CanvasNodeVisual {
  return {
    bounds: ({ radius: r }) => ({ minX: -r, minY: -r, maxX: r, maxY: r }),
    hitTest: ({ x, y }, { node }) => x * x + y * y <= node.radius * node.radius,
    draw(ctx, { node, snapshot }) {
      const r = node.radius
      const width = Math.min(
        r / 2,
        node.style.strokeWidth / snapshot.viewport.zoom
      )
      ctx.beginPath()
      ctx.arc(0, 0, r - width / 2, 0, Math.PI * 2)
      ctx.fill()
      if (width > 0) {
        ctx.lineWidth = width
        ctx.stroke()
      }
      if (r * snapshot.viewport.zoom < 9) return
      ctx.scale(r / 16, r / 16)
      ctx.lineWidth = 1.6
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      ctx.beginPath()
      for (const [start, ...points] of glyphs[kind]) {
        ctx.moveTo(...start)
        for (const point of points) ctx.lineTo(...point)
      }
      ctx.stroke()
    },
    svg({ node, snapshot }) {
      const r = node.radius
      const width = Math.min(
        r / 2,
        node.style.strokeWidth / snapshot.viewport.zoom
      )
      const { stroke, fill } = node.style
      const circle = {
        type: 'circle' as const,
        cx: 0,
        cy: 0,
        r: r - width / 2,
        fill,
        stroke,
        strokeWidth: width
      }
      if (r * snapshot.viewport.zoom < 9) return [circle]
      return [
        circle,
        ...glyphs[kind].map((points) => ({
          type: 'polyline' as const,
          points: points.map(([x, y]) => [(x * r) / 16, (y * r) / 16] as const),
          fill: 'none',
          stroke,
          strokeWidth: r / 10,
          strokeLineCap: 'round' as const,
          strokeLineJoin: 'round' as const
        }))
      ]
    }
  }
}
