import { describe, expect, it } from 'vitest'
import { GraphStore } from '@graphspotlight/core'
import { resolveGeoAnchors } from '@graphspotlight/adapter-maplibre'
import {
  admitCsv,
  admitJson,
  catalog,
  csvEdges,
  csvNodes,
  nestedLocation,
  ownJson
} from '../examples/geo-maplibre/shared/data'

function outcomes(graph = catalog) {
  return resolveGeoAnchors(new GraphStore(graph).snapshot(), {
    id: 'nested',
    read: nestedLocation
  }).nodes
}
describe('geographic infrastructure public consumer admission', () => {
  it('binds nested business JSON without changing numeric and empty-string IDs or topology positions', () => {
    const graph = admitJson(ownJson),
      before = JSON.stringify(graph)
    expect(outcomes(graph).map((node) => [node.id, node.status])).toEqual([
      [0, 'valid'],
      ['', 'valid'],
      ['unlocated', 'missing']
    ])
    expect(JSON.stringify(graph)).toBe(before)
  })
  it('retains all original services while separating missing, domain-invalid and polar diagnostics', () => {
    expect(outcomes().map((node) => node.status)).toEqual([
      'valid',
      'valid',
      'valid',
      'valid',
      'missing',
      'invalid',
      'unsupported-projection'
    ])
  })
  it('converts only mapped decimal coordinate columns and preserves leading zero source identity', () => {
    const graph = admitCsv(csvNodes, csvEdges)
    expect(graph.nodes[0].id).toBe('001')
    expect(graph.nodes[0].data).toMatchObject({
      longitude: '13.405',
      latitude: '52.52',
      location: { longitude: 13.405, latitude: 52.52 }
    })
    expect(outcomes(graph).map((node) => node.status)).toEqual([
      'valid',
      'valid',
      'missing',
      'unsupported-projection',
      'invalid'
    ])
  })
  it.each(['nope', 'Infinity', '1e999', '0x10'])(
    'rejects malformed/nonfinite CSV coordinate %s before publication',
    (value) => {
      expect(() =>
        admitCsv(csvNodes.replace('13.405', value), csvEdges)
      ).toThrow(/nodes line 2, longitude/)
    }
  )
  it('rejects bad endpoints and duplicate identities before returning any candidate', () => {
    expect(() =>
      admitCsv(csvNodes, csvEdges.replace('002', 'unknown'))
    ).toThrow()
    expect(() =>
      admitJson('{"nodes":[{"id":0},{"id":"0"}],"edges":[]}')
    ).toThrow()
  })
})
