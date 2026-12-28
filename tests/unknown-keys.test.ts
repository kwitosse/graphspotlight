// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { parseDot, parseMermaid } from '@graphspotlight/adapter-diagram'
import { parseGexf } from '@graphspotlight/adapter-gexf'
import { parseGraphMl } from '@graphspotlight/adapter-graphml'
import { graphSnapshotToGraphology } from '@graphspotlight/adapter-graphology'
import { resolveGeoAnchors } from '@graphspotlight/adapter-maplibre'
import { createGraphStore } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { runGraphExportJob } from '@graphspotlight/export-browser'
import { createForceLayout } from '@graphspotlight/layouts'
import {
  CanvasGraphRenderer,
  createGraphAnnotations
} from '@graphspotlight/renderer'

const graph = {
  nodes: [{ id: 'a' }, { id: 'b' }],
  edges: [{ id: 'ab', source: 'a', target: 'b' }]
}
const engine = (options: object) => () =>
  createGraphEngine({ graph, ...options } as never).destroy()

describe('a wrong key in style rules', () => {
  const rules = (styleRules: unknown) => engine({ styleRules })

  it('names the key, the rule and the allowed keys', () => {
    expect(rules({ nodes: [{ id: 'kind', resolve: () => ({}) }] })).toThrow(
      'Style rule "kind" has the unknown key "resolve". Allowed: id, when, appearance.'
    )
    expect(rules({ node: [] })).toThrow(
      'styleRules has the unknown key "node". Allowed: nodes, edges.'
    )
    expect(
      rules({ nodes: [{ id: 'kind', appearance: { edge: {} } }] })
    ).toThrow(
      'The appearance of a rule for nodes has the unknown key "edge". Allowed: node, label.'
    )
  })

  it('names wrong keys inside the appearance', () => {
    expect(
      rules({ nodes: [{ id: 'kind', appearance: { node: { color: 'red' } } }] })
    ).toThrow(
      /^The node appearance has the unknown key "color"\. Allowed: .*fill/
    )
    const running = createGraphEngine({ graph })
    expect(() =>
      running.setInteractionStyles({ hovered: {} } as never)
    ).toThrow(
      'Unknown interaction style "hovered". Allowed: dimmed, highlight, hover,'
    )
    running.destroy()
  })

  it('still takes all allowed keys', () => {
    expect(
      rules({
        nodes: [
          {
            id: 'kind',
            when: () => true,
            appearance: { node: { fill: '#fff' }, label: { fill: '#000' } }
          }
        ],
        edges: []
      })
    ).not.toThrow()
  })
})

/** The first key is the wrong one, the others belong to the allowed keys. */
const named = (key: string, ...allowed: string[]) =>
  new RegExp(`"${key}".*Allowed: .*${allowed.join('.*')}`)

it.each<[string, () => unknown, RegExp]>([
  [
    'viewEdgeAggregation',
    engine({ viewEdgeAggregation: { by: 'x' } }),
    named('by')
  ],
  [
    'viewProjection',
    engine({ viewProjection: { filter: 1 } }),
    named('filter')
  ],
  [
    'viewportConstraints',
    engine({ viewportConstraints: { extent: [] } }),
    named('extent', 'panExtent')
  ],
  [
    'styleTransitions',
    () => new CanvasGraphRenderer({ styleTransitions: { speed: 1 } as never }),
    named('speed', 'duration')
  ],
  [
    'annotations',
    () =>
      createGraphAnnotations({
        version: 1,
        annotations: [{ id: 'note', text: 'Hi', colour: 'red' }]
      } as never),
    named('colour', 'id')
  ],
  [
    'force accessors',
    () => createForceLayout({ accessors: { weight: () => 1 } } as never),
    named('weight', 'maxNodes')
  ],
  [
    'Graphology export',
    () =>
      graphSnapshotToGraphology(createGraphStore(graph).snapshot(), {
        pretty: true
      } as never),
    named('pretty')
  ],
  [
    'map anchors',
    () =>
      resolveGeoAnchors(createGraphStore(graph).snapshot(), {
        zoom: 3
      } as never),
    named('zoom')
  ]
])('%s names the wrong key and the allowed ones', (_name, run, message) => {
  expect(run).toThrow(message)
})

it.each<[string, () => unknown]>([
  ['Mermaid', () => parseMermaid('graph TD\na-->b', { depth: 3 } as never)],
  ['DOT', () => parseDot('digraph { a -> b }', { depth: 3 } as never)],
  ['GEXF', () => parseGexf('<gexf/>', { depth: 3 } as never)],
  ['GraphML', () => parseGraphMl('<graphml/>', { depth: 3 } as never)]
])('reading %s reports the wrong option', (_name, read) => {
  expect(JSON.stringify(read())).toMatch(
    /Unknown option \\"depth\\"\. Allowed: \w+, /
  )
})

it('the export job names the wrong option', async () => {
  await expect(
    runGraphExportJob({ graphJson: '{"nodes":[]}' }, {
      timeout: 5
    } as never)
  ).rejects.toThrow(
    'Unknown job option "timeout". Allowed: signal, timeoutMs, executablePath, onPhase.'
  )
})
