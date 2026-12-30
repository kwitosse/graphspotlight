import type { GraphViewGroup } from '@graphspotlight/engine'
import type {
  BuiltInEdgeShape,
  BuiltInNodeShape,
  GraphAnnotation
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
  send?(content: unknown): void
  /** Replaces the download where the page may not start one itself. */
  save_image?(dataUrl: string): void
}

export interface State {
  _graph: GraphData
  _options: Options
  /** Positions by node ID, written after a layout and after dragging. */
  _positions: Record<string, readonly [number, number]>
  _notes?: GraphAnnotation[]
  _selection: { readonly nodes: string[]; readonly edges: string[] }
}

/** A category index, a share of the numeric range, a CSS color, or nothing. */
export type ColorValue = number | string | null

export type Values = Readonly<Record<string, unknown>>

/** A date is a text in ISO format. */
export type ColumnValue = string | number | readonly string[] | null

export interface Column {
  readonly label: string
  readonly kind: 'text' | 'number' | 'time'
}

/** What people can filter by, with the places of its columns. */
export interface Facet {
  readonly label: string
  readonly range: boolean
  readonly nodes?: number
  readonly edges?: number
}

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
  /** Longitude and latitude, or x, y and z. */
  readonly place?: readonly number[]
  /** The plane of a 3D view. */
  readonly layer?: string
  /** Attributes in the order of the columns. */
  readonly values?: readonly ColumnValue[]
  /** Attributes to compare with an earlier version. */
  readonly fields?: Values
}
export interface EdgeData {
  readonly color?: ColorValue
  readonly size?: number | null
  readonly line?: 'solid' | 'dashed' | 'dotted' | 'thick'
  readonly tooltip?: string
  /** Values that the layout reads, by its option. */
  readonly layout?: Values
  /** Values that a ready-made look draws, by its option. */
  readonly style?: Values
  /** Attributes in the order of the columns. */
  readonly values?: readonly ColumnValue[]
  /** Attributes to compare with an earlier version. */
  readonly fields?: Values
  /** The way on a map, as longitudes and latitudes. */
  readonly route?: readonly (readonly [number, number])[]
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

/** What another version of the graph had. The IDs are those of today. */
export interface Earlier {
  readonly nodes: readonly {
    readonly id: string
    readonly label: string
    readonly fields: Values
  }[]
  readonly edges: readonly {
    readonly id: string
    readonly source: string
    readonly target: string
    readonly directed: boolean
    readonly label?: string
    readonly fields: Values
  }[]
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
      readonly domain: readonly [number, number]
      readonly other: string | null
    }

/** What the depth of a 3D view means. */
export type Space =
  | { readonly axes: readonly [string, string, string]; readonly unit: string }
  /** From bottom to top. */
  | { readonly layers: readonly string[] }

export interface Options {
  readonly layout: LayoutName
  readonly direction: 'TB' | 'BT' | 'LR' | 'RL'
  readonly height: number
  readonly theme: 'auto' | 'light' | 'dark'
  readonly palette?: PaletteName
  readonly nodeColor: ColorScale | null
  readonly edgeColor: ColorScale | null
  readonly hasSizes: boolean
  /** Boxes with the name inside instead of circles. `true` is for layers only. */
  readonly boxes?: boolean | 'always'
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
  readonly space?: Space
  /** A web address with {x}, {y} and {z}. Without it, the map needs no network. */
  readonly tiles?: { readonly url: string; readonly attribution: string } | null
  /** Adds the path finder and a menu that hides and shows items. */
  readonly explore?: boolean
  readonly minimap?: boolean
  /** Questions about the graph, answered with colors and sizes. */
  readonly analysis?: boolean
  readonly notes?: boolean
  readonly history?: boolean
  readonly before?: Earlier | null
  /** The columns with one moment, or with a start and an end. */
  readonly timeline?: {
    readonly nodes?: readonly number[]
    readonly edges?: readonly number[]
  } | null
  /** The edge columns with the time of an event, or its start and end. */
  readonly events?: readonly number[] | null
  /** What can be equal in a pattern. `chosen` means that all of it must be. */
  readonly patterns?: {
    readonly nodes: readonly number[]
    readonly edges: readonly number[]
    readonly chosen: boolean
  } | null
  readonly columns?: {
    readonly nodes: readonly Column[]
    readonly edges: readonly Column[]
  }
  readonly filters?: readonly Facet[]
  /** Which columns the table shows. Without it, there is no table. */
  readonly table?: {
    readonly nodes: readonly number[]
    readonly edges: readonly number[]
  } | null
  readonly title: string
}
