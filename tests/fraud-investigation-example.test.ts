import { describe, expect, it } from 'vitest'
import {
  Case,
  PASS_ON_TIME,
  toVisibleGraph,
  type CaseData
} from '../examples/react/fraud-investigation/src/case'
import { toCsv } from '../examples/react/fraud-investigation/src/panel'
import {
  CASE_END,
  CASE_START,
  createSampleCase
} from '../examples/react/fraud-investigation/src/sample'

const HOUR = 3_600_000
/** Accounts named by letters with payments such as ['a', 'b', hour, amount]. */
function caseOf(...payments: [string, string, number, number][]) {
  const data: CaseData = {
    entities: [...new Set(payments.flatMap(([a, b]) => [a, b]))].map((id) => ({
      id,
      kind: id.startsWith('shop') ? 'business' : 'account',
      label: id
    })),
    links: payments.map(([source, target, hour, amount], index) => ({
      id: String(index),
      type: 'payment',
      source,
      target,
      payments: [{ time: hour * HOUR, amount }]
    })),
    alerts: []
  }
  return new Case(data)
}

describe('following money', () => {
  it('respects the order of payments and the time limit', () => {
    const limit = PASS_ON_TIME / HOUR
    const data = caseOf(
      ['b', 'early', 1, 100],
      ['a', 'b', 2, 100],
      ['b', 'c', 2 + limit, 60],
      ['b', 'late', 3 + limit, 40]
    )
    expect(data.trace('a', 'out').nodes).toEqual(['a', 'b', 'c'])
    expect(data.trace('c', 'in').nodes).toEqual(['c', 'b', 'a'])
  })

  it('never counts more than what came in', () => {
    const data = caseOf(
      ['a', 'b', 1, 100],
      ['other', 'b', 2, 900],
      ['b', 'c', 3, 80],
      ['b', 'd', 4, 920]
    )
    const trace = data.trace('a', 'out')
    expect(trace.ends).toEqual([
      { id: 'c', amount: 80 },
      { id: 'd', amount: 20 }
    ])
  })

  it('stops at businesses and finds money that returns', () => {
    const data = caseOf(
      ['a', 'shop', 1, 50],
      ['shop', 'b', 2, 50],
      ['a', 'c', 3, 10],
      ['c', 'a', 4, 10]
    )
    const trace = data.trace('a', 'out')
    expect(trace.nodes).not.toContain('b')
    expect(trace.ends).toContainEqual({ id: 'a', amount: 10 })
  })

  it('handles an account without payments', () => {
    expect(caseOf(['a', 'b', 1, 5]).trace('b', 'out')).toMatchObject({
      nodes: ['b'],
      links: [],
      ends: []
    })
  })
})

describe('the sample case', () => {
  const data = new Case(createSampleCase())
  const [ring, firms, club] = data.alerts.map(({ account }) => account)

  it('is the same every time and stays within its two weeks', () => {
    expect(createSampleCase()).toEqual(createSampleCase())
    for (const link of data.links.values()) {
      expect(data.entities.has(link.source)).toBe(true)
      expect(data.entities.has(link.target)).toBe(true)
      for (const { time, amount } of link.type === 'payment'
        ? link.payments
        : []) {
        expect(time).toBeGreaterThanOrEqual(CASE_START)
        expect(time).toBeLessThanOrEqual(CASE_END)
        expect(amount).toBeGreaterThan(0)
      }
    }
  })

  it('flags both rings and nobody else', () => {
    const flagged = [...data.entities.keys()].filter((id) => data.isFlagged(id))
    const [first, second, ...others] = data.groups()
    expect(first!.accounts).toContain(ring)
    expect(second!.accounts).toContain(firms)
    expect([...first!.accounts, ...second!.accounts].sort()).toEqual(
      flagged.sort()
    )
    expect(flagged).toHaveLength(13)
    expect(others.every((group) => group.flagged === 0)).toBe(true)
    expect(data.factsOf(club!).signs).toEqual([])
  })

  it('traces no more than the ring received', () => {
    const { ends } = data.trace(ring!, 'out')
    const total = ends.reduce((sum, { amount }) => sum + amount, 0)
    expect(ends.map(({ id }) => id)).toEqual(['exchange', 'cash'])
    expect(total).toBeLessThan(data.factsOf(ring!).received)
  })

  it('shows opened parties, filters and only the trace', () => {
    const opened = new Set([ring!, ...data.neighbors(ring!)])
    const filters = { kinds: new Set<never>(), minAmount: 0 }
    const graph = toVisibleGraph(data, opened, filters)
    expect(graph.nodes).toHaveLength(opened.size)
    expect(graph.nodes.find(({ id }) => id === ring)!.data!.missing).toBe(0)
    const filtered = toVisibleGraph(data, opened, {
      kinds: new Set(['device'] as const),
      minAmount: 3000
    })
    expect(filtered.nodes).toHaveLength(opened.size - 1)
    expect(
      filtered.edges.every(
        ({ data }) => data!.type === 'uses' || data!.total >= 3000
      )
    ).toBe(true)
    const trace = data.trace(ring!, 'out')
    const all = new Set(data.entities.keys())
    const only = toVisibleGraph(data, all, filters, trace, true)
    expect(only.nodes).toHaveLength(trace.nodes.length)
    expect(only.edges).toHaveLength(trace.links.length)
  })

  it('writes the case file as CSV', () => {
    expect(toCsv(data, [ring!]).split('\n')[1]).toMatch(
      /^Account 4471,\d+,\d+,passes on; shared device; new account$/
    )
  })
})
