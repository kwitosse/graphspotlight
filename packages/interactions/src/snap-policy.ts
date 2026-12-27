import type { Point } from '@graphspotlight/core'

/** How dragged nodes line up. */
export interface GraphSnapDragPolicy {
  /** Line up edges and centers with other visible nodes. Default true. */
  readonly guides?: boolean
  /** Keep the same gap as between other nodes in the row or column. Default true. */
  readonly spacing?: boolean
  /** Where nothing else fits, put the center of the grabbed node on a grid. */
  readonly grid?: false | number | Readonly<Point>
  /** How near in CSS pixels a node must come. Default 6. */
  readonly tolerancePx?: number
  /** CSS color of the lines. Default '#db2777'. */
  readonly color?: string
}

/** Checks the options for lining up dragged nodes and fills in the defaults. */
export function resolveSnapDrag(
  input: true | GraphSnapDragPolicy
): Required<GraphSnapDragPolicy> {
  const {
    guides = true,
    spacing = true,
    grid = false,
    tolerancePx = 6,
    color = '#db2777'
  } = input === true ? {} : input
  const size = typeof grid === 'number' ? { x: grid, y: grid } : grid
  if (
    typeof guides !== 'boolean' ||
    typeof spacing !== 'boolean' ||
    typeof color !== 'string' ||
    !(tolerancePx >= 0 && tolerancePx < Infinity) ||
    (size !== false &&
      !(size.x > 0 && size.y > 0 && Number.isFinite(size.x + size.y)))
  )
    throw new TypeError('Invalid snapDrag policy.')
  return { guides, spacing, grid, tolerancePx, color }
}
