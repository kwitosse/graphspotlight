import {
  arrangement,
  gap,
  oneOf,
  readNumbers,
  type ArrangementOptions,
  type DirectLayout,
  type NodeField
} from './arrange.js'

export interface ScatterLayoutOptions<N = unknown> extends Pick<
  ArrangementOptions,
  'center'
> {
  /** The number that decides how far right a node is. */
  readonly x: NodeField<N, number>
  /** The number that decides how far up a node is. */
  readonly y: NodeField<N, number>
  /** `'log'` spreads small numbers and needs numbers above 0. */
  readonly xScale?: 'linear' | 'log'
  readonly yScale?: 'linear' | 'log'
  /** Distance between the smallest and the largest number. Default 800. */
  readonly width?: number
  /** The same from bottom to top. Default 500. */
  readonly height?: number
}

export interface ScatterLayout<N = unknown, E = unknown> extends DirectLayout<
  N,
  E
> {
  /** Where a pair of numbers is, for tick marks. Null before the first run. */
  positionOf(
    x: number,
    y: number
  ): { readonly x: number; readonly y: number } | null
}

/**
 * Creates a layout that places nodes by two of their numbers, such as cost and
 * traffic, like a scatter plot with edges. Positions are exact, so nodes with
 * similar numbers can overlap.
 */
export function createScatterLayout<N = unknown, E = unknown>(
  options: ScatterLayoutOptions<N>
): ScatterLayout<N, E> {
  const { xScale = 'linear', yScale = 'linear' } = options
  const width = gap(options.width ?? 800, 'width')
  const height = gap(options.height ?? 500, 'height')
  oneOf(xScale, ['linear', 'log'], 'xScale')
  oneOf(yScale, ['linear', 'log'], 'yScale')
  const center = options.center ?? { x: 0, y: 0 }
  let scales: readonly ((value: number) => number)[] | null = null
  const layout = arrangement<N, E>(
    { name: 'scatter', options, keepsOrigin: true },
    (draft) => {
      const read = (field: 'x' | 'y', kind: 'linear' | 'log', size: number) => {
        const values = readNumbers(
          draft.nodes,
          options[field],
          field,
          (value) =>
            typeof value === 'number' && (kind === 'linear' || value > 0)
              ? value
              : NaN
        )
        const scale = createScale(values, kind, size)
        values.forEach((value, node) => (draft[field][node] = scale(value)))
        return scale
      }
      const across = read('x', xScale, width)
      // The y axis of the canvas points down, the one of a chart up.
      scales = [across, read('y', yScale, -height)]
    }
  )
  return Object.freeze({
    ...layout,
    positionOf(x: number, y: number) {
      if (!scales) return null
      const point = {
        x: scales[0]!(x) + center.x,
        y: scales[1]!(y) + center.y
      }
      return Number.isFinite(point.x + point.y) ? point : null
    }
  })
}

function createScale(
  values: Float64Array,
  kind: 'linear' | 'log',
  size: number
): (value: number) => number {
  const convert = kind === 'log' ? Math.log : (value: number) => value
  let low = Infinity
  let high = -Infinity
  for (const value of values) {
    low = Math.min(low, convert(value))
    high = Math.max(high, convert(value))
  }
  return high === low
    ? () => 0
    : (value) => ((convert(value) - low) / (high - low) - 0.5) * size
}
