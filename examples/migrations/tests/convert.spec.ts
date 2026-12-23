import { expect, test } from '@playwright/test'
import cytoscape, { type ElementDefinition } from 'cytoscape'
import { fromCytoscape } from '../cytoscape/convert'
import { fromReactFlow } from '../react-flow/convert'
import { fromVisNetwork } from '../vis-network/convert'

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
