import type { Point } from '@graphora/core'

import type { LayoutNodePosition, LayoutResult } from './types.js'
import {
  boundsFromPoints,
  freezeLayoutResult,
  validateFiniteNumber,
  validateInteger
} from './utils.js'

export const DEFAULT_NO_OVERLAP_MINIMUM_DISTANCE = 48
export const DEFAULT_NO_OVERLAP_ITERATIONS = 8

export interface NoOverlapOptions {
  readonly minimumDistance?: number
  readonly iterations?: number
}

interface NormalizedNoOverlapOptions {
  readonly minimumDistance: number
  readonly iterations: number
}

interface MutableLayoutNodePosition {
  readonly id: LayoutNodePosition['id']
  readonly key: LayoutNodePosition['key']
  readonly position: Point
}

export function applyNoOverlap(
  result: LayoutResult,
  options: NoOverlapOptions = {}
): LayoutResult {
  const normalizedOptions = normalizeNoOverlapOptions(options)
  const positions = result.positions.map(
    (nodePosition): MutableLayoutNodePosition => ({
      id: nodePosition.id,
      key: nodePosition.key,
      position: {
        x: nodePosition.position.x,
        y: nodePosition.position.y
      }
    })
  )

  if (
    positions.length <= 1 ||
    normalizedOptions.minimumDistance === 0 ||
    normalizedOptions.iterations === 0
  ) {
    return freezeFromMutablePositions(positions)
  }

  for (
    let iteration = 0;
    iteration < normalizedOptions.iterations;
    iteration += 1
  ) {
    let moved = false

    for (let firstIndex = 0; firstIndex < positions.length; firstIndex += 1) {
      for (
        let secondIndex = firstIndex + 1;
        secondIndex < positions.length;
        secondIndex += 1
      ) {
        moved =
          separatePair(
            positions[firstIndex].position,
            positions[secondIndex].position,
            normalizedOptions.minimumDistance,
            firstIndex,
            secondIndex
          ) || moved
      }
    }

    if (!moved) {
      break
    }
  }

  return freezeFromMutablePositions(positions)
}

function separatePair(
  first: Point,
  second: Point,
  minimumDistance: number,
  firstIndex: number,
  secondIndex: number
): boolean {
  let dx = second.x - first.x
  let dy = second.y - first.y
  let distance = Math.hypot(dx, dy)

  if (distance >= minimumDistance) {
    return false
  }

  if (distance === 0) {
    const axis = deterministicAxis(firstIndex, secondIndex)
    dx = axis.x
    dy = axis.y
    distance = 1
  }

  const push = (minimumDistance - distance) / 2
  const unitX = dx / distance
  const unitY = dy / distance

  first.x -= unitX * push
  first.y -= unitY * push
  second.x += unitX * push
  second.y += unitY * push

  return true
}

function deterministicAxis(firstIndex: number, secondIndex: number): Point {
  return (firstIndex + secondIndex) % 2 === 0 ? { x: 0, y: 1 } : { x: 1, y: 0 }
}

function freezeFromMutablePositions(
  positions: readonly MutableLayoutNodePosition[]
): LayoutResult {
  return freezeLayoutResult(
    positions,
    boundsFromPoints(positions.map((position) => position.position))
  )
}

function normalizeNoOverlapOptions(
  options: NoOverlapOptions
): NormalizedNoOverlapOptions {
  const minimumDistance =
    options.minimumDistance ?? DEFAULT_NO_OVERLAP_MINIMUM_DISTANCE
  const iterations = options.iterations ?? DEFAULT_NO_OVERLAP_ITERATIONS

  validateFiniteNumber(minimumDistance, 'No-overlap minimum distance')
  validateInteger(iterations, 'No-overlap iterations')

  if (minimumDistance < 0) {
    throw new RangeError(
      'No-overlap minimum distance must be greater than or equal to 0.'
    )
  }

  if (iterations < 0) {
    throw new RangeError(
      'No-overlap iterations must be greater than or equal to 0.'
    )
  }

  return Object.freeze({ minimumDistance, iterations })
}
