import { describe, expect, it, vi } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
import {
  createForceLayout,
  createForceSimulation,
  ForceAccessorError
} from '@graphspotlight/layouts'
import { createBrowserWorkerForceSimulation } from '@graphspotlight/layouts/browser'
import { createWebGLForceLayout } from '@graphspotlight/layout-webgl'
import { runPriorityForce } from '../apps/storybook/src/recipes/priority-force'

const pair = createGraphStore({
  nodes: [
    { id: 'heavy', position: { x: -40, y: -30 } },
    { id: 'peer', position: { x: 40, y: 30 } }
  ],
  edges: [{ id: 'spring', source: 'heavy', target: 'peer' }]
}).snapshot()
const scalar = { iterations: 12, seed: 182 }
const firstStep = { pins: [], positionUpdates: [], ticks: 1, sequence: 1 }

describe('relative node mass', () => {
  it('separates spring strength from inertia on an exactly pinned fixture', async () => {
    const run = async (m: number, k: number) =>
      (await runPriorityForce(m, k, 'cpu')).nodes.map((node) => node.moved)
    const normal = await run(1, 0.4),
      heavy = await run(4, 0.4),
      strong = await run(1, 0.8)
    expect(normal[0]).toBe(0)
    expect(normal[1]).toBeGreaterThan(1)
    expect(normal[2]).toBeGreaterThan(1)
    expect(heavy[0]).toBe(0)
    expect(heavy[1]).toBeCloseTo(normal[1] / 4, 12)
    expect(heavy[2]).toBe(normal[2])
    expect(strong[1]).toBeCloseTo(2 * normal[1], 12)
    expect(strong[2]).toBeCloseTo(2 * normal[2], 12)
    expect(await run(1, 0)).toEqual([0, 0, 0])
  })
  it('preserves unit mass exactly and changes response to charge without changing emitted charge', () => {
    expect(
      createForceLayout({ ...scalar, accessors: { nodeMass: () => 1 } }).run(
        pair
      )
    ).toEqual(createForceLayout(scalar).run(pair))
    const run = (mass: number) =>
      createForceLayout({
        iterations: 1,
        centerStrength: 0,
        accessors: {
          nodeCharge: () => -120,
          linkStrength: () => 0,
          nodeMass: (n) => (n.id === 'heavy' ? mass : 1)
        }
      }).run(pair).positions
    const normal = run(1),
      lighter = run(0.5)
    expect(lighter[1]).toEqual(normal[1])
    expect(lighter[0].position.x + 40).toBeCloseTo(
      2 * (normal[0].position.x + 40),
      12
    )
    expect(lighter[0].position.x).toBeLessThan(normal[0].position.x)
  })
  it('scales only the new impulse each tick; manual and one-shot kernels agree', async () => {
    const solo = createGraphStore({
      nodes: [{ id: 'heavy', position: { x: 64, y: 0 } }]
    }).snapshot()
    const options = {
      ...scalar,
      centerStrength: 0.25,
      accessors: { nodeMass: () => 4 }
    }
    const session = await createForceSimulation(options).createSession(solo, {
      fixedNodes: []
    })
    try {
      const x1 = (await session.step(firstStep)).positions[0].position.x
      const x2 = (await session.step({ ...firstStep, sequence: 2 }))
        .positions[0].position.x
      const alpha = Math.pow(0.001, 1 / 300)
      expect(x1).toBeCloseTo(64 - (0.6 * 64 * 0.25 * alpha) / 4, 12)
      expect(x2).toBeCloseTo(
        x1 + 0.6 * (x1 - 64 - (x1 * 0.25 * alpha * alpha) / 4),
        12
      )
      expect(
        createForceLayout({ ...options, iterations: 2 }).run(solo).positions[0]
          .position.x
      ).toBe(x2)
    } finally {
      session.dispose()
    }
  })
  it.each([0, -1, NaN, Infinity, -Infinity, 1e-10, 1e10, null])(
    'rejects mass %s before Worker allocation',
    async (mass) => {
      const options = { accessors: { nodeMass: () => mass as number } }
      expect(() => createForceLayout(options).run(pair)).toThrow(
        ForceAccessorError
      )
      const workerFactory = vi.fn(() => {
        throw new Error('unexpected Worker')
      })
      await expect(
        createBrowserWorkerForceSimulation({
          ...options,
          workerFactory
        }).createSession(pair, { fixedNodes: [] })
      ).rejects.toMatchObject({ accessor: 'nodeMass', itemKey: 'heavy' })
      expect(workerFactory).not.toHaveBeenCalled()
    }
  )
  it('accepts both finite mass bounds and rejects mass on WebGL even through structural options', () => {
    for (const mass of [1e-9, 1e9])
      expect(
        createForceLayout({
          iterations: 0,
          accessors: { nodeMass: () => mass }
        }).run(pair).positions
      ).toHaveLength(2)
    const options = { ...scalar, accessors: { nodeMass: () => 2 } }
    expect(() => createWebGLForceLayout(options)).toThrow(
      /does not support nodeMass/
    )
  })
})
