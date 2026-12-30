import { expect, test } from 'vitest'
import { createFolderLevels } from '../examples/react/graphify-viewer/src/folders'
import { closedAtFirst } from '../examples/react/graphify-viewer/src/open-large'
import {
  OUTSIDE,
  parseGraph,
  readGraph
} from '../examples/react/graphify-viewer/src/read-graph'

const node = (id: string, file = 'src/a.ts') => ({
  id,
  label: id,
  file_type: 'code',
  source_file: file,
  source_location: 'L1'
})

test('reads nodes and links and says how many links lead nowhere', () => {
  const { graph, skippedEdges } = readGraph({
    nodes: [
      node('a'),
      node('b', 'src\\b.ts'),
      node('a'),
      node('c', '@scope/x')
    ],
    links: [
      {
        source: 'a',
        target: 'b',
        relation: 'imports_from',
        confidence: 'EXTRACTED'
      },
      { source: 'b', target: 'a', relation: 'calls', confidence: 'INFERRED' },
      { source: 'a', target: 'gone' },
      null
    ]
  })
  expect(
    graph.nodes.map(({ id, data }) => [id, data!.file, data!.kind])
  ).toEqual([
    ['a', 'src/a.ts', 'code'],
    ['b', 'src/b.ts', 'code'],
    ['c', '', OUTSIDE]
  ])
  expect(graph.edges.map(({ data }) => data)).toEqual([
    { relation: 'imports from', found: true },
    { relation: 'calls', found: false }
  ])
  expect(skippedEdges).toBe(2)
})

test('reads edges under the name that newer NetworkX versions use', () => {
  const { graph } = readGraph({
    nodes: [node('a'), node('b')],
    edges: [{ source: 'a', target: 'b' }]
  })
  expect(graph.edges).toHaveLength(1)
})

test.each([
  ['{', 'not valid JSON'],
  ['[]', 'Choose graph.json'],
  ['{"nodes":[],"links":[]}', 'no nodes']
])('explains why %s cannot be drawn', (text, message) => {
  expect(() => parseGraph(text)).toThrow(message)
})

test('names the folders from the outside in and leaves shared ones out', () => {
  const levels = createFolderLevels(['app/src/a.ts', 'app/src/ui/b.ts', ''])
  const names = (file: string) => levels.map((level) => level(file))
  expect(names('app/src/ui/b.ts')).toEqual(['ui', 'b.ts'])
  expect(names('app/src/a.ts')).toEqual(['a.ts', 'a.ts'])
  expect(names('')).toEqual(['Outside the project', 'Outside the project'])
})

test('opens the largest folder first until enough groups show', () => {
  const group = (id: string, size: number, parentId?: string) => ({
    id,
    label: id,
    showAmount: true as const,
    nodeIds: Array.from({ length: size }, (_, index) => `${id}${index}`),
    ...(parentId ? { parentId } : {})
  })
  const groups = [
    group('src', 0),
    group('docs', 5),
    group('src/a', 90, 'src'),
    group('src/b', 10, 'src')
  ]
  expect(closedAtFirst(groups, 3)).toEqual(['docs', 'src/a', 'src/b'])
  expect(closedAtFirst(groups, 2)).toHaveLength(4)
})
