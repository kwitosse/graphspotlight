// Internal point, bounds and validation helpers shared by the interaction state
// machines. Not part of the public @graphspotlight/interactions API.

import { type GraphBounds, type Point } from '@graphspotlight/core'
import { type ScreenPoint, type ViewportState } from '@graphspotlight/renderer'

export function areNullablePointsEqual(
  previousPoint: Point | null,
  nextPoint: Point | null
): boolean {
  if (previousPoint === null || nextPoint === null) {
    return previousPoint === nextPoint
  }

  return arePointsEqual(previousPoint, nextPoint)
}

export function arePointArraysEqual(
  previousPoints: readonly Point[],
  nextPoints: readonly Point[]
): boolean {
  if (previousPoints.length !== nextPoints.length) {
    return false
  }

  return previousPoints.every((point, index) => {
    const nextPoint = nextPoints[index]

    return nextPoint !== undefined && arePointsEqual(point, nextPoint)
  })
}

export function arePointsEqual(
  previousPoint: Point,
  nextPoint: Point
): boolean {
  return previousPoint.x === nextPoint.x && previousPoint.y === nextPoint.y
}

export function areNullableBoundsEqual(
  previousBounds: GraphBounds | null,
  nextBounds: GraphBounds | null
): boolean {
  if (previousBounds === null || nextBounds === null) {
    return previousBounds === nextBounds
  }

  return (
    previousBounds.minX === nextBounds.minX &&
    previousBounds.minY === nextBounds.minY &&
    previousBounds.maxX === nextBounds.maxX &&
    previousBounds.maxY === nextBounds.maxY &&
    previousBounds.width === nextBounds.width &&
    previousBounds.height === nextBounds.height
  )
}

export function distanceBetweenPoints(
  previousPoint: Point,
  nextPoint: Point
): number {
  return Math.hypot(
    nextPoint.x - previousPoint.x,
    nextPoint.y - previousPoint.y
  )
}

export function freezeNullablePoint<TPoint extends Point | ScreenPoint>(
  point: TPoint | null
): TPoint | null {
  return point === null ? null : freezePoint(point)
}

export function freezePoint<TPoint extends Point | ScreenPoint>(
  point: TPoint
): TPoint {
  return Object.freeze({
    x: point.x,
    y: point.y
  }) as TPoint
}

export function validatePoint(point: Point | ScreenPoint, label: string): void {
  if (
    typeof point !== 'object' ||
    point === null ||
    typeof point.x !== 'number' ||
    !Number.isFinite(point.x) ||
    typeof point.y !== 'number' ||
    !Number.isFinite(point.y)
  ) {
    throw new Error(`${label} must contain finite x and y numbers.`)
  }
}

export function validateFiniteNumber(value: number, label: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number.`)
  }
}

export function validateViewportZoom(viewport: ViewportState): void {
  if (
    typeof viewport !== 'object' ||
    viewport === null ||
    typeof viewport.zoom !== 'number' ||
    !Number.isFinite(viewport.zoom) ||
    viewport.zoom <= 0
  ) {
    throw new Error('Drag viewport zoom must be a positive finite number.')
  }
}
