import { describe, expect, it } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import { DagConstraintError } from '@graphspotlight/layouts'
import {
  createTeamLaneLayout,
  LaneLayoutError,
  type TeamLaneGeometry,
  type TeamLaneLayoutOptions
} from '../examples/shared/team-lanes.js'
import {
  impactByTeam,
  insertService,
  measurements,
  teamGraph,
  TEAM_LABELS,
  TEAM_ORDER,
  type ServiceRecord
} from '../examples/shared/team-lanes-data.js'

const PADDING = { top: 6, right: 8, bottom: 20, left: 8 }
const base: TeamLaneLayoutOptions<ServiceRecord> = {
  lane: (node) => node.data?.team,
  laneOrder: TEAM_ORDER,
  laneLabel: (id) => TEAM_LABELS[id] ?? id
}

function setup(
  options: Partial<TeamLaneLayoutOptions<ServiceRecord>> = {},
  inserted = false
) {
  const layout = createTeamLaneLayout<ServiceRecord>({ ...base, ...options })
  const engine = createGraphEngine<ServiceRecord>({
    graph: teamGraph(inserted),
    layout
  })
  engine.updateNodeMeasurements(measurements(inserted))
  const run = async () => {
    engine.setLayoutGeometry(engine.createLayoutGeometry({ padding: PADDING }))
    await engine.runLayout()
    return layout.getLaneGeometry()!
  }
  return { layout, engine, run }
}

type Box = { minX: number; maxX: number; minY: number; maxY: number }
function boxes(engine: ReturnType<typeof setup>['engine']): Map<string, Box> {
  const sizes = new Map(
    engine.getNodeMeasurements().map((m) => [String(m.id), m])
  )
  return new Map(
    engine.viewSnapshot().nodes.map((node) => {
      const s = sizes.get(String(node.id))!
      const p = node.position!
      return [
        String(node.id),
        {
          minX: p.x - s.width / 2 - PADDING.left,
          maxX: p.x + s.width / 2 + PADDING.right,
          minY: p.y - s.height / 2 - PADDING.top,
          maxY: p.y + s.height / 2 + PADDING.bottom
        }
      ]
    })
  )
}
const overlaps = (a: Box, b: Box) =>
  a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY
const inside = (
  b: Box,
  r: { x: number; y: number; width: number; height: number }
) =>
  b.minX >= r.x &&
  b.maxX <= r.x + r.width &&
  b.minY >= r.y &&
  b.maxY <= r.y + r.height

function assertClean(geometry: TeamLaneGeometry, all: Map<string, Box>) {
  for (const lane of geometry.lanes)
    for (const key of lane.nodeKeys) {
      const box = all.get(key)!
      expect(inside(box, lane.rect), `${key} inside ${lane.id}`).toBe(true)
      expect(overlaps(box, lane.header), `${key} clears header`).toBe(false)
    }
  const list = [...all]
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++)
      expect(
        overlaps(list[i][1], list[j][1]),
        `${list[i][0]} vs ${list[j][0]}`
      ).toBe(false)
  for (let i = 1; i < geometry.lanes.length; i++)
    expect(geometry.lanes[i].rect.y).toBeGreaterThanOrEqual(
      geometry.lanes[i - 1].rect.y + geometry.lanes[i - 1].rect.height
    )
}

describe('team lane recipe (LAY-11)', () => {
  it('orders declared lanes, explains the missing category and keeps cards off headers', async () => {
    const { engine, run, layout } = setup()
    const geometry = await run()
    expect(geometry.lanes.map((l) => [l.id, l.label, l.missing])).toEqual([
      ['platform', 'Platform', false],
      ['payments', 'Payments', false],
      ['checkout', 'Checkout', false],
      ['data', 'Data & Reporting', false],
      ['unassigned', 'No owner', true]
    ])
    expect(geometry.missingNodeKeys).toEqual(['legacy-cron'])
    expect(geometry.undeclaredLaneIds).toEqual([])
    expect(geometry.crossLaneEdgeKeys).toContain('ledger->events-etl')
    expect(geometry.crossLaneEdgeKeys).not.toContain('cart->checkout-api')
    assertClean(geometry, boxes(engine))
    // Stages are shared columns: every edge moves forward along the flow axis.
    const all = boxes(engine)
    for (const edge of engine.snapshot().edges)
      expect(all.get(edge.targetKey)!.minX).toBeGreaterThan(
        all.get(edge.sourceKey)!.maxX
      )
    const ranks = layout.getDagDiagnostics()!.ranks
    const stage0 = ranks.find((r) => r.layer === 0)!.nodeKeys
    expect([...stage0].sort()).toEqual(['identity', 'kafka', 'postgres'])
  })

  it('is deterministic and keeps lanes stable when a team is filtered out', async () => {
    const { engine, run } = setup()
    const first = await run()
    const again = await run()
    expect(again.lanes).toEqual(first.lanes)
    engine.setViewFilters([
      {
        id: 'hide-data',
        kind: 'node-filter',
        predicate: (node) => node.data?.team !== 'data'
      }
    ])
    const filtered = await run()
    expect(filtered.lanes.map((l) => l.id)).toEqual(
      first.lanes.map((l) => l.id)
    )
    expect(filtered.emptyLaneIds).toEqual(['data'])
    for (const id of ['platform', 'payments', 'checkout'])
      expect(filtered.lanes.find((l) => l.id === id)!.rect.y).toBe(
        first.lanes.find((l) => l.id === id)!.rect.y
      )
    assertClean(filtered, boxes(engine))
  })

  it('keeps prior stages and sibling order when a service is inserted', async () => {
    const { engine, run, layout } = setup()
    await run()
    const before = new Map(
      layout
        .getDagDiagnostics()!
        .ranks.flatMap((r) => r.nodeKeys.map((k) => [k, r.layer]))
    )
    insertService(engine)
    const after = await run()
    expect(after.stableBaselineUsed).toBe(true)
    expect(after.lanes.find((l) => l.id === 'payments')!.nodeKeys).toContain(
      'fraud-check'
    )
    const ranks = new Map(
      layout
        .getDagDiagnostics()!
        .ranks.flatMap((r) => r.nodeKeys.map((k) => [k, r.layer]))
    )
    // fraud-check sits between identity and payments-api, so only its
    // descendants may move down a stage; unrelated services keep their stage.
    for (const key of [
      'postgres',
      'kafka',
      'identity',
      'ledger',
      'cart',
      'events-etl'
    ])
      expect(ranks.get(key)).toBe(before.get(key))
    assertClean(after, boxes(engine))
  })

  it('grows only the affected lane on resize and lays out top-to-bottom too', async () => {
    const { engine, run } = setup()
    const first = await run()
    engine.updateNodeMeasurements([{ id: 'ledger', width: 104, height: 140 }])
    const resized = await run()
    const height = (g: TeamLaneGeometry, id: string) =>
      g.lanes.find((l) => l.id === id)!.rect.height
    expect(height(resized, 'payments')).toBeGreaterThan(
      height(first, 'payments')
    )
    expect(height(resized, 'platform')).toBe(height(first, 'platform'))
    assertClean(resized, boxes(engine))

    const tb = setup({ direction: 'TB' })
    const vertical = await tb.run()
    expect(vertical.direction).toBe('TB')
    tb.engine.setViewFilters([
      {
        id: 'hide-data',
        kind: 'node-filter',
        predicate: (n) => n.data?.team !== 'data'
      }
    ])
    const emptyColumn = (await tb.run()).lanes.find((l) => l.id === 'data')!
    expect(emptyColumn.nodeKeys).toEqual([])
    expect(emptyColumn.rect.width).toBeGreaterThanOrEqual(160)
    tb.engine.setViewFilters([])
    await tb.run()
    const all = boxes(tb.engine)
    for (const lane of vertical.lanes)
      for (const key of lane.nodeKeys) {
        expect(inside(all.get(key)!, lane.rect)).toBe(true)
        expect(overlaps(all.get(key)!, lane.header)).toBe(false)
      }
    for (const edge of tb.engine.snapshot().edges)
      expect(all.get(edge.targetKey)!.minY).toBeGreaterThan(
        all.get(edge.sourceKey)!.maxY
      )
  })

  it('explains incompatible stages, missing space and pins instead of guessing', async () => {
    const conflict = setup({
      dag: { constraints: { layers: [{ nodeId: 'payments-api', layer: 0 }] } }
    })
    await expect(conflict.run()).rejects.toBeInstanceOf(DagConstraintError)
    expect(conflict.layout.getLaneGeometry()).toBeNull()

    const cramped = setup({ maxLaneSize: 80 })
    const error = await cramped.run().catch((e: unknown) => e)
    expect(error).toBeInstanceOf(LaneLayoutError)
    expect((error as LaneLayoutError).kind).toBe('space')
    expect((error as LaneLayoutError).laneId).toBe('platform')

    expect(() =>
      createTeamLaneLayout({ ...base, controlledNodeKeys: ['postgres'] })
    ).toThrow(LaneLayoutError)
    expect(() =>
      createTeamLaneLayout({ ...base, laneOrder: ['a', 'a'] })
    ).toThrow(/declared twice/)
  })

  it('reports undeclared categories and supports an investigation by team', async () => {
    const { run } = setup({ laneOrder: ['payments'] })
    const geometry = await run()
    expect(geometry.lanes.map((l) => l.id)).toEqual([
      'payments',
      'checkout',
      'data',
      'platform',
      'unassigned'
    ])
    expect(geometry.undeclaredLaneIds).toEqual(['checkout', 'data', 'platform'])
    const graph = teamGraph()
    const impact = impactByTeam(
      'postgres',
      graph.edges,
      (id) => graph.nodes.find((n) => n.id === id)!.data.team ?? 'unassigned'
    )
    expect(Object.keys(impact).sort()).toEqual([
      'checkout',
      'data',
      'payments',
      'unassigned'
    ])
  })
})
