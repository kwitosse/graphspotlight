import type { GraphViewGroup } from '@graphspotlight/engine'
import type {
  BuiltInEdgeShape,
  BuiltInNodeShape
} from '@graphspotlight/renderer'
import type { LayoutName } from './layout'
import type { Look } from './looks'
import type { PaletteName } from './theme'

/** The part of the anywidget model that this package uses. */
export interface Model {
  get<K extends keyof State>(name: K): State[K]
  set<K extends keyof State>(name: K, value: State[K]): void
  save_changes(): void
  on(event: string, handler: (...values: never[]) => void): void
  off(event: string, handler: (...values: never[]) => void): void
  /** Replaces the download where the page may not start one itself. */
  save_image?(dataUrl: string): void
}

export interface State {
  _graph: GraphData
  _options: Options
  /** Positions by node ID, written after a layout and after dragging. */
  _positions: Record<string, readonly [number, number]>
  _selection: { readonly nodes: string[]; readonly edges: string[] }
}

/** A category index, a share of the numeric range, a CSS color, or nothing. */
export type ColorValue = number | string | null

export type Values = Readonly<Record<string, unknown>>

export interface NodeData {
  readonly color?: ColorValue
  /** Share of the largest value, from 0 to 1. */
  readonly size?: number | null
  readonly tooltip?: string
  /** Values that the layout reads, by its option. */
  readonly layout?: Values
  /** Values that a ready-made look draws, by its option. */
  readonly style?: Values
  readonly shape?: BuiltInNodeShape
}
export interface EdgeData {
  readonly color?: ColorValue
  readonly size?: number | null
  readonly tooltip?: string
  /** Values that the layout reads, by its option. */
  readonly layout?: Values
  /** Values that a ready-made look draws, by its option. */
  readonly style?: Values
}

export interface GraphData {
  readonly nodes: readonly (NodeData & {
    readonly id: string
    readonly label: string
    readonly position?: readonly [number, number]
  })[]
  readonly edges: readonly (EdgeData & {
    readonly id: string
    readonly source: string
    readonly target: string
    readonly directed: boolean
    readonly label?: string
  })[]
}

export type ColorScale =
  | {
      readonly kind: 'categories'
      readonly title: string
      readonly labels: readonly string[]
      /** Whether items without a color of their own exist. */
      readonly other: string | null
    }
  | {
      readonly kind: 'range'
      readonly title: string
      readonly min: string
      readonly max: string
      readonly other: string | null
    }

export interface Options {
  readonly layout: LayoutName
  readonly direction: 'TB' | 'BT' | 'LR' | 'RL'
  readonly height: number
  readonly theme: 'auto' | 'light' | 'dark'
  readonly palette?: PaletteName
  readonly nodeColor: ColorScale | null
  readonly edgeColor: ColorScale | null
  readonly hasSizes: boolean
  /** Layers only: boxes with the name inside instead of circles. */
  readonly boxes?: boolean
  readonly layoutOptions?: Values
  /** Which options read `layout` of a node, and which that of an edge. */
  readonly layoutFields?: readonly [readonly string[], readonly string[]]
  /** What the numbers along the two axes are. */
  readonly axisTitles?: readonly [string, string]
  readonly nodeStyle?: Look | null
  readonly edgeStyle?: Look | null
  readonly edgeShape?: BuiltInEdgeShape | null
  readonly groups?: readonly GraphViewGroup[]
  /** The groups that are closed at first. */
  readonly collapsedGroups?: readonly string[]
  readonly highlightNeighbors: boolean
  readonly wheelZoom: boolean
  readonly toolbar: boolean
  readonly title: string
}
