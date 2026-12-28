import { readFileSync } from 'node:fs'
import Ajv from 'ajv'
import { describe, expect, it } from 'vitest'
import {
  parseRawGraphJson,
  serializeRawGraph,
  validateRawGraph
} from '@graphspotlight/core'
import { parseSavedView, groupViewNodeId } from '@graphspotlight/engine'
import {
  contractFixtures,
  emptyView
} from './fixtures/documentation-contracts.js'

const ajv = new Ajv({
  allErrors: true,
  validateFormats: false,
  $data: false,
  strictNumbers: true,
  // IDs may be text or numbers.
  allowUnionTypes: true
})
const schemas = Object.fromEntries(
  ['raw-graph', 'saved-view'].map((name) => [
    name,
    JSON.parse(
      readFileSync(
        new URL(
          `../docs/public/schemas/v1/${name}.schema.json`,
          import.meta.url
        ),
        'utf8'
      )
    )
  ])
)
const validators = Object.fromEntries(
  Object.entries(schemas).map(([name, schema]) => [name, ajv.compile(schema)])
)
describe('versioned JSON documentation contracts', () => {
  for (const fixture of contractFixtures)
    it(fixture.name, () => {
      const validate = validators[fixture.kind]
      expect(validate(fixture.value), JSON.stringify(validate.errors)).toBe(
        fixture.schema
      )
      const parse = () =>
        fixture.kind === 'raw-graph'
          ? parseRawGraphJson(JSON.stringify(fixture.value))
          : parseSavedView(fixture.value)
      if (fixture.runtime) {
        const canonical = parse()
        expect(validate(canonical), JSON.stringify(validate.errors)).toBe(true)
        if (fixture.kind === 'saved-view')
          expect(parseSavedView(JSON.stringify(canonical))).toEqual(canonical)
        else
          expect(
            parseRawGraphJson(
              serializeRawGraph(
                canonical as ReturnType<typeof parseRawGraphJson>
              )
            )
          ).toBeDefined()
      } else expect(parse).toThrow()
    })
  it('retains reconstruction, defaults and migration policies', () => {
    const parsed = parseSavedView({
      ...emptyView(),
      extra: 'ignored',
      camera: { center: { x: 0, y: 0, extra: 1 }, zoom: 1, extra: 1 },
      projection: null,
      edgeAggregation: null,
      presentation: null,
      grouping: {
        groups: [{ id: 'g', nodeIds: null, extra: 1 }],
        collapsedGroupIds: ['g', 'g'],
        extra: 1
      }
    })
    expect(parsed).not.toHaveProperty('extra')
    expect(parsed).not.toHaveProperty('projection')
    expect(parsed).not.toHaveProperty('edgeAggregation')
    expect(parsed).not.toHaveProperty('presentation')
    expect(parsed.grouping).toEqual({
      groups: [{ id: 'g', nodeIds: [] }],
      collapsedGroupIds: ['g']
    })
    expect(parsed.camera).toEqual({ center: { x: 0, y: 0 }, zoom: 1 })
    const projection = parseSavedView({
      ...emptyView(),
      projection: {
        id: 'p',
        terminalNodeIds: [2, '2', 1],
        viaNodeIds: [],
        edgeIds: []
      }
    }).projection!
    expect(projection).toMatchObject({
      terminalNodeIds: ['1', '2'],
      maxHops: 4,
      maxFanout: 64,
      maxVisits: 50000,
      maxOutputEdges: 500,
      maxWitnessItems: 10000
    })
    expect(
      parseSavedView(
        { version: 0 },
        {
          migrate: (previous) => {
            expect(Object.isFrozen(previous)).toBe(true)
            return emptyView()
          }
        }
      )
    ).toEqual(emptyView())
    expect(() =>
      parseSavedView(
        { version: 0 },
        { migrate: () => ({ ...emptyView(), camera: null }) }
      )
    ).toThrow()
    expect(() =>
      parseSavedView({ version: 0 }, { migrate: () => ({ version: 0 }) })
    ).toThrow()
    expect(
      parseSavedView({
        ...emptyView(),
        grouping: { groups: [{ id: 'g' }], collapsedGroupIds: [] },
        syntheticPositions: [{ id: groupViewNodeId('g'), position: null }]
      }).syntheticPositions
    ).toHaveLength(1)
  })
  it('does not confuse opaque JS runtime data with JSON', () => {
    const cyclic: Record<string, unknown> = {}
    cyclic.self = cyclic
    let getterCalls = 0
    const accessor = {
      get value() {
        getterCalls++
        return 1
      }
    }
    for (const data of [
      new Date(),
      new Map(),
      () => true,
      1n,
      cyclic,
      accessor,
      { missing: undefined },
      { number: Infinity }
    ]) {
      const graph = { nodes: [{ id: 'a', data }] }
      expect(() => validateRawGraph(graph)).not.toThrow()
      expect(() => serializeRawGraph(graph)).toThrow()
    }
    expect(getterCalls).toBe(0)
  })
})
