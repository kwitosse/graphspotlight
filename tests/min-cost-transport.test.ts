import { describe, expect, it } from 'vitest'
import {
  compareCapacity,
  solveTransport,
  transportCases,
  type TransportProblem
} from '../apps/storybook/src/recipes/min-cost-transport'

// Independent reference: enumerate every bounded integer lane assignment and
// check node balances directly. This shares neither paths nor residual state.
function reference(problem: TransportProblem) {
  const net = new Map(problem.nodes.map(({ id }) => [id, 0]))
  let best = Infinity
  let maxDelivered = 0

  function visit(index: number, cents: number) {
    const lane = problem.lanes[index]
    if (!lane) {
      if (problem.nodes.every(({ id, balance }) => net.get(id) === balance))
        best = Math.min(best, cents)
      let delivered = 0
      for (const { id, balance } of problem.nodes) {
        const sent = net.get(id)!
        if (sent < Math.min(0, balance) || sent > Math.max(0, balance)) return
        if (balance < 0) delivered -= sent
      }
      maxDelivered = Math.max(maxDelivered, delivered)
      return
    }
    const tail = net.get(lane.from)!
    const head = net.get(lane.to)!
    for (let units = 0; units <= lane.capacity; units++) {
      net.set(lane.from, tail + units)
      net.set(lane.to, head - units)
      visit(index + 1, cents + units * lane.unitCents)
    }
    net.set(lane.from, tail)
    net.set(lane.to, head)
  }

  visit(0, 0)
  return { best, maxDelivered }
}

function checkPlan(
  problem: TransportProblem,
  result: ReturnType<typeof solveTransport>
) {
  expect(result.status).toBe('optimal')
  if (result.status !== 'optimal') throw new Error('Expected an optimal plan.')
  expect(result.shipments.map(({ id }) => id)).toEqual(
    problem.lanes.map(({ id }) => id)
  )
  const balance = new Map(problem.nodes.map(({ id }) => [id, 0]))
  let cents = 0
  for (const [i, lane] of problem.lanes.entries()) {
    const { units } = result.shipments[i]
    expect(Number.isInteger(units)).toBe(true)
    expect(units).toBeGreaterThanOrEqual(0)
    expect(units).toBeLessThanOrEqual(lane.capacity)
    balance.set(lane.from, balance.get(lane.from)! + units)
    balance.set(lane.to, balance.get(lane.to)! - units)
    cents += units * lane.unitCents
  }
  expect([...balance.values()]).toEqual(
    problem.nodes.map(({ balance }) => balance)
  )
  expect(result.totalCents).toBe(cents)
}

describe('bounded min-cost transport host recipe', () => {
  it('reroutes the individually cheapest shipment to meet both orders at a lower total cost', () => {
    const { problem } = transportCases[0]
    const before = structuredClone(problem)
    const result = solveTransport(problem)
    checkPlan(problem, result)
    expect(reference(problem)).toEqual({ best: 2650, maxDelivered: 7 })
    expect(result).toMatchObject({
      routedUnits: 7,
      totalCents: 2650,
      shipments: [
        { id: 'north-hub', units: 3 },
        { id: 'hub-east', units: 0 },
        { id: 'hub-west', units: 3 },
        { id: 'north-west', units: 1 },
        { id: 'south-east', units: 3 },
        { id: 'south-west', units: 0 }
      ]
    })
    expect(compareCapacity(problem)).toEqual({
      units: 7,
      cut: 7,
      totalCents: 3700
    })
    expect(solveTransport(problem)).toEqual(result)
    expect(problem).toEqual(before)
  })

  it('prices the limited hub correctly without changing the demand or maximum volume', () => {
    const { problem } = transportCases[1]
    const result = solveTransport(problem)
    checkPlan(problem, result)
    expect(reference(problem)).toEqual({ best: 3350, maxDelivered: 7 })
    expect(result).toMatchObject({ totalCents: 3350, routedUnits: 7 })
    expect(compareCapacity(problem).units).toBe(7)
  })

  it('distinguishes exhausted network capacity from an unbalanced order', () => {
    const blocked = transportCases[2].problem
    const unbalanced = transportCases[3].problem
    expect(reference(blocked)).toEqual({ best: Infinity, maxDelivered: 4 })
    expect(solveTransport(blocked)).toMatchObject({
      status: 'infeasible',
      reason: 'capacity',
      routedUnits: 4
    })
    expect(compareCapacity(blocked)).toMatchObject({ units: 4, cut: 4 })
    expect(reference(unbalanced)).toEqual({ best: Infinity, maxDelivered: 7 })
    expect(solveTransport(unbalanced, 0)).toEqual({
      status: 'infeasible',
      reason: 'balance',
      scanned: 0,
      augmentations: 0,
      routedUnits: 0
    })
  })

  it('counts actual arc scans and withholds a plan and price after interruption', () => {
    const { problem } = transportCases[0]
    expect(solveTransport(problem, 0)).toEqual({
      status: 'budget-exhausted',
      scanned: 0,
      augmentations: 0,
      routedUnits: 0
    })
    expect(solveTransport(problem, 100)).toEqual({
      status: 'budget-exhausted',
      scanned: 100,
      augmentations: 1,
      routedUnits: 3
    })
    const complete = solveTransport(problem)
    expect(solveTransport(problem, complete.scanned - 1)).toMatchObject({
      status: 'budget-exhausted'
    })
    expect(solveTransport(problem, complete.scanned)).toEqual(complete)
  })

  it('matches enumeration on cycles, parallel and opposite arcs, zero capacities and ties', () => {
    const nodes = [
      { id: 's', balance: 2 },
      { id: 'a', balance: 0 },
      { id: 'b', balance: 0 },
      { id: 't', balance: -2 }
    ]
    const endpoints = [
      ['s', 'a'],
      ['s', 'a'],
      ['a', 'b'],
      ['b', 'a'],
      ['b', 't'],
      ['a', 't'],
      ['s', 't']
    ]
    let state = 216
    const draw = (limit: number) => {
      state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0
      return state % limit
    }
    for (let i = 0; i < 40; i++) {
      const lanes = endpoints.map(([from, to], index) => ({
        id: String(index),
        from,
        to,
        capacity: draw(3),
        unitCents: draw(5)
      }))
      const problem = { nodes, lanes }
      const answer = reference(problem)
      const result = solveTransport(problem)
      expect(result.routedUnits).toBe(answer.maxDelivered)
      if (Number.isFinite(answer.best)) {
        checkPlan(problem, result)
        expect(result).toHaveProperty('totalCents', answer.best)
      } else {
        expect(result).toMatchObject({
          status: 'infeasible',
          reason: 'capacity'
        })
        expect(result).not.toHaveProperty('shipments')
      }
    }
  })

  it('returns a zero-cost empty shipment and rejects inputs outside the pilot', () => {
    expect(
      solveTransport({ nodes: [{ id: 'idle', balance: 0 }], lanes: [] }, 0)
    ).toMatchObject({
      status: 'optimal',
      totalCents: 0,
      shipments: []
    })
    const { problem } = transportCases[0]
    const lane = problem.lanes[0]
    expect(() =>
      solveTransport({ ...problem, lanes: [{ ...lane, unitCents: -1 }] })
    ).toThrow(/prices/)
    expect(() =>
      solveTransport({ ...problem, lanes: [{ ...lane, capacity: 1.5 }] })
    ).toThrow(/capacities/)
    expect(() =>
      solveTransport({ ...problem, lanes: [{ ...lane, to: lane.from }] })
    ).toThrow(/endpoints/)
    expect(() => solveTransport({ ...problem, lanes: [lane, lane] })).toThrow(
      /distinct/
    )
    expect(() =>
      solveTransport({
        ...problem,
        nodes: [...problem.nodes, { id: 'spare', balance: 24 }]
      })
    ).toThrow(/Total supply/)
    expect(() => solveTransport(problem, 30_001)).toThrow(/work limit/)
  })
})
