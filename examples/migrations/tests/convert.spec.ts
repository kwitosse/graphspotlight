import { expect, test } from '@playwright/test'
import cytoscape, { type ElementDefinition } from 'cytoscape'
import Graph from 'graphology'
import { fromCytoscape } from '../cytoscape/convert'
import { fromGoJS } from '../gojs/convert'
import { fromForceGraph } from '../react-force-graph/convert'
import { fromReactFlow } from '../react-flow/convert'
import { fromSigma } from '../sigma/convert'
import { fromVisNetwork } from '../vis-network/convert'
import { fromYFiles, type YFilesNode } from '../yfiles/convert'

test('React Flow positions become centers in graph coordinates', () => {
  const nodes = [
    {
      id: 'child',
      parentId: 'team',
      position: { x: 10, y: 20 },
      width: 40,
      height: 20,
      data: { label: 'Child' }
    },
    { id: 'team', position: { x: 100, y: 200 }, data: { label: 'Team' } }
  ]
  const edges = [
    { id: 'e', source: 'team', target: 'child', label: 'owns', data: { n: 1 } }
  ]
  const graph = fromReactFlow(nodes, edges, { keepPositions: true })
  expect(graph.nodes).toEqual([
    {
      id: 'child',
      label: 'Child',
      data: { label: 'Child' },
      position: { x: 130, y: 230 }
    },
    {
      id: 'team',
      label: 'Team',
      data: { label: 'Team' },
      position: { x: 100, y: 200 }
    }
  ])
  expect(graph.edges).toEqual(edges)
  expect(fromReactFlow(nodes, edges).nodes[0]).not.toHaveProperty('position')
})

test('Cytoscape.js elements convert as a list and from a running instance', () => {
  const elements: ElementDefinition[] = [
    { data: { id: 'a', label: 'A' }, position: { x: 1, y: 2 } },
    { data: { id: 'b' }, position: { x: 3, y: 4 } },
    { data: { id: 'ab', source: 'a', target: 'b', label: 'calls' } }
  ]
  const expected = {
    nodes: [
      {
        id: 'a',
        label: 'A',
        data: { id: 'a', label: 'A' },
        position: { x: 1, y: 2 }
      },
      { id: 'b', label: 'b', data: { id: 'b' }, position: { x: 3, y: 4 } }
    ],
    edges: [
      {
        id: 'ab',
        source: 'a',
        target: 'b',
        label: 'calls',
        data: { id: 'ab', source: 'a', target: 'b', label: 'calls' }
      }
    ]
  }
  expect(fromCytoscape(elements, { keepPositions: true })).toEqual(expected)

  const cy = cytoscape({ headless: true, elements, layout: { name: 'preset' } })
  const live = cy.elements().jsons() as unknown as ElementDefinition[]
  expect(fromCytoscape(live, { keepPositions: true })).toEqual(expected)
})

test('Sigma.js graphs keep keys and direction, and y points down', () => {
  const graph = new Graph()
  graph.addNode('a', { label: 'A', x: 1, y: 2, size: 12 })
  graph.addNode('b')
  graph.addDirectedEdgeWithKey('ab', 'a', 'b', { label: 'calls', size: 3 })
  graph.addUndirectedEdgeWithKey('link', 'b', 'a')
  const result = fromSigma(graph, { keepPositions: true, scale: 100 })
  expect(result.nodes).toEqual([
    {
      id: 'a',
      label: 'A',
      data: { label: 'A', x: 1, y: 2, size: 12 },
      position: { x: 100, y: -200 }
    },
    { id: 'b', label: 'b', data: {} }
  ])
  expect(result.edges).toEqual([
    {
      id: 'ab',
      source: 'a',
      target: 'b',
      directed: true,
      label: 'calls',
      data: { label: 'calls', size: 3 }
    },
    {
      id: 'link',
      source: 'b',
      target: 'a',
      directed: false,
      data: {}
    }
  ])
  expect(fromSigma(graph).nodes[0]).not.toHaveProperty('position')
})

test('vis-network arrows become the direction of the edge', () => {
  const edge = (arrows?: object | string) => {
    const [result] = fromVisNetwork(
      [{ id: 1 }, { id: 2 }],
      [{ id: 'e', from: 1, to: 2, arrows: arrows as string }]
    ).edges!
    return [result!.source, result!.target, result!.directed]
  }
  expect(edge('to')).toEqual([1, 2, true])
  expect(edge({ to: { enabled: true } })).toEqual([1, 2, true])
  expect(edge({ to: { enabled: false } })).toEqual([1, 2, false])
  expect(edge('from')).toEqual([2, 1, true])
  expect(edge('to, from')).toEqual([1, 2, false])
  expect(edge()).toEqual([1, 2, false])
})

test('vis-network positions are kept on request', () => {
  const nodes = [{ id: 1, x: 5, y: 0 }, { id: 2 }]
  const graph = fromVisNetwork(nodes, [], { keepPositions: true })
  expect(graph.nodes).toEqual([
    { id: 1, label: '1', data: nodes[0], position: { x: 5, y: 0 } },
    { id: 2, label: '2', data: nodes[1] }
  ])
})

test('react-force-graph links keep their ends after the first drawing', () => {
  const a = { id: 'a', name: 'A', x: 5, y: 0 }
  const b = { id: 2 }
  const graph = fromForceGraph(
    {
      nodes: [a, b],
      links: [
        { source: 'a', target: 2 },
        { source: a, target: b, name: 'calls', calls: 3 },
        { source: 2, target: 'a', id: 'back' }
      ]
    },
    { keepPositions: true }
  )
  expect(graph.nodes).toEqual([
    { id: 'a', label: 'A', data: a, position: { x: 5, y: 0 } },
    { id: 2, label: '2', data: b }
  ])
  expect(graph.edges).toEqual([
    { id: '["a",2]#1', source: 'a', target: 2, data: {} },
    {
      id: '["a",2]#2',
      source: 'a',
      target: 2,
      label: 'calls',
      data: { name: 'calls', calls: 3 }
    },
    { id: 'back', source: 2, target: 'a', data: { id: 'back' } }
  ])
})

// yFiles needs a license, so this graph only has the members that are read.
test('yFiles nodes, nested groups and edges convert', () => {
  const node = (id: string, x: number, text?: string): YFilesNode => ({
    layout: { x, y: 10, width: 40, height: 20 },
    labels: text === undefined ? [] : [{ text }],
    tag: { id }
  })
  const company = node('company', 0, 'Company')
  const team = node('team', 0)
  const a = node('a', 100, 'A')
  const b = node('b', 200)
  const parents = new Map([
    [team, company],
    [a, team]
  ])
  const edge = (sourceNode: YFilesNode, targetNode: YFilesNode) => ({
    sourceNode,
    targetNode,
    labels: [{ text: 'calls' }],
    tag: { n: 1 }
  })
  const inside = edge(a, company)
  const source = {
    nodes: [a, company, team, b],
    edges: [edge(a, b), edge(b, team), inside],
    isGroupNode: (item: YFilesNode) => item === company || item === team,
    getParent: (item: YFilesNode) => parents.get(item) ?? null
  }
  const nodeId = ({ tag }: YFilesNode) => (tag as { id: string }).id

  const result = fromYFiles(source, { nodeId, keepPositions: true })
  expect(result.graph).toEqual({
    nodes: [
      { id: 'a', label: 'A', data: { id: 'a' }, position: { x: 120, y: 20 } },
      { id: 'b', label: 'b', data: { id: 'b' }, position: { x: 220, y: 20 } }
    ],
    edges: [
      { source: 'a', target: 'b', label: 'calls', data: { n: 1 } },
      {
        source: 'b',
        target: 'a',
        label: 'calls',
        data: { n: 1 },
        attributes: { 'graphora:edgeGroups': { target: 'team' } }
      }
    ]
  })
  expect(result.groups).toEqual([
    { id: 'company', label: 'Company', nodeIds: [] },
    { id: 'team', parentId: 'company', nodeIds: ['a'] }
  ])
  expect(result.skippedEdges).toEqual([inside])

  const other = fromYFiles(source, { nodeId, edgeId: () => 'e' })
  expect(other.graph.nodes[0]).not.toHaveProperty('position')
  expect(other.graph.edges![0]!.id).toBe('e')
})

test('GoJS model arrays convert to nodes, groups and edges', () => {
  const nodes = [
    { key: 1, text: 'One', group: 'team' },
    { key: 'team', text: 'Team', isGroup: true, group: 'company' },
    { key: 'company', isGroup: true },
    { key: -2 }
  ]
  const links = [
    { key: 'e', from: 1, to: -2, text: 'calls' },
    { from: -2, to: 1 },
    { from: 1, to: 'team' },
    { from: 1 },
    { from: 'company', to: -2 }
  ]
  const result = fromGoJS(nodes, links, {
    position: ({ key }) => (key === 1 ? { x: 5, y: 0 } : undefined)
  })
  expect(result.graph).toEqual({
    nodes: [
      { id: 1, label: 'One', data: nodes[0], position: { x: 5, y: 0 } },
      { id: -2, label: '-2', data: nodes[3] }
    ],
    edges: [
      { id: 'e', source: 1, target: -2, label: 'calls', data: links[0] },
      { source: -2, target: 1, data: links[1] },
      {
        source: 1,
        target: -2,
        data: links[4],
        attributes: { 'graphora:edgeGroups': { source: 'company' } }
      }
    ]
  })
  expect(result.groups).toEqual([
    { id: 'team', label: 'Team', parentId: 'company', nodeIds: [1] },
    { id: 'company', nodeIds: [] }
  ])
  expect(result.skippedLinks).toEqual([links[2], links[3]])
})
