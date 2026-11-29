import { expect, it, vi } from 'vitest'
import type { EdgePathGeometry } from '@graphspotlight/renderer'
import { traceFilledPath } from '../examples/vanilla/waterpipe/src/waterpipe.js'

it('fills 72% of an asymmetric Bézier by arc length starting at the source', () => {
  const context = {
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    arc: vi.fn()
  }
  const geometry: EdgePathGeometry = {
    kind: 'quadratic',
    source: { x: 0, y: 0 },
    control: { x: 280, y: -180 },
    target: { x: 310, y: 65 },
    arrowFrom: { x: 280, y: -180 },
    label: { x: 217.5, y: -73.75 }
  }
  traceFilledPath(context, geometry, 0)
  expect(context.moveTo).not.toHaveBeenCalled()
  traceFilledPath(context, geometry, 0.72)
  expect(context.moveTo).toHaveBeenCalledWith(0, 0)

  const [cx, cy, x, y] = context.quadraticCurveTo.mock.calls[0]
  const t = cx / geometry.control.x
  expect(cy).toBeCloseTo(geometry.control.y * t, 8)
  expect(x).toBeCloseTo(2 * (1 - t) * t * 280 + t * t * 310, 8)
  expect(y).toBeCloseTo(2 * (1 - t) * t * -180 + t * t * 65, 8)
  // Integrate the derivative independently of the implementation's chord table.
  const length = (end: number) => {
    const step = end / 2048
    let sum = 0
    for (let i = 0; i < 2048; i++) {
      const u = (i + 0.5) * step
      sum += Math.hypot(
        2 * (280 * (1 - u) + 30 * u),
        2 * (-180 * (1 - u) + 245 * u)
      )
    }
    return sum * step
  }
  expect(length(t) / length(1)).toBeCloseTo(0.72, 5)
  expect(t).not.toBeCloseTo(0.72, 2)
  traceFilledPath(context, geometry, 1)
  expect(context.quadraticCurveTo).toHaveBeenLastCalledWith(280, -180, 310, 65)
})
