import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { isRemote, readGraphFile } from '../mcp/src/files'
import {
  changeGraph,
  describeGraph,
  followEdges,
  listEdges,
  readGraph,
  readPartialGraph
} from '../mcp/src/graph'
import { createPage } from '../mcp/src/page'

const chain = readGraph({
  title: 'Chain',
  nodes: [{ id: 'a', label: 'Alpha' }, { id: 'b' }, { id: 'c' }, { id: 'd' }],
  edges: [
    { source: 'a', target: 'b' },
    { source: 'b', target: 'c', label: 'uses' },
    { source: 'd', target: 'c' }
  ]
})

describe('arguments from an assistant', () => {
  it('accepts numbers as IDs and creates nodes that only edges mention', () => {
    const graph = readGraph({
      nodes: [{ id: 1, label: 'One' }],
      edges: [{ source: 1, target: 2 }]
    })
    expect(graph.nodes).toEqual([{ id: '1', label: 'One' }, { id: '2' }])
    expect(graph).toMatchObject({ title: 'Graph', layout: 'force' })
  })

  it('ignores what is unfinished while the assistant writes', () => {
    expect(readPartialGraph(undefined).nodes).toEqual([])
    expect(
      readPartialGraph({ nodes: [{ id: 'pay' }, { id: 'or' }] }).nodes
    ).toEqual([{ id: 'pay' }])
    const graph = readPartialGraph({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ source: 'a', target: 'b' }, { source: 'a' }]
    })
    expect(graph.nodes).toHaveLength(2)
    expect(graph.edges).toHaveLength(1)
  })
})

describe('changes', () => {
  it('completes known nodes, removes edges with their nodes and marks new ones', () => {
    const { graph, notes } = changeGraph(chain, {
      set_nodes: [{ id: 'a', group: 'New' }, { id: 'e' }],
      add_edges: [{ source: 'a', target: 'e' }],
      remove_nodes: ['d']
    })
    expect(graph.nodes[0]).toEqual({ id: 'a', label: 'Alpha', group: 'New' })
    expect(graph.edges).toHaveLength(3)
    expect(graph.highlight).toEqual(['e'])
    expect(notes).toEqual([])
    expect(chain.nodes).toHaveLength(4)
  })

  it('names what it did not find', () => {
    const { notes } = changeGraph(chain, {
      remove_nodes: ['x'],
      remove_edges: [{ source: 'a', target: 'c' }],
      highlight: ['a', 'y']
    })
    expect(notes).toEqual([
      'Not removed, because there is no such node: x.',
      'Not removed, because there is no such edge: a to c.',
      'Not marked, because there is no such node: y.'
    ])
  })
})

describe('questions', () => {
  it('follows edges with and against the arrows', () => {
    const everything = { steps: Infinity }
    expect(
      followEdges(chain, 'alpha', { follow: 'outgoing', ...everything })
    ).toContain('1 step (1): b\n2 steps (1): c')
    expect(followEdges(chain, 'c', { follow: 'incoming', steps: 1 })).toContain(
      '1 step (2): b, d'
    )
    expect(followEdges(chain, 'a', { follow: 'incoming', ...everything })).toBe(
      'a has no incoming edges.'
    )
  })

  it('finds a path or says that there is none', () => {
    const options = { steps: Infinity, to: 'd' }
    expect(followEdges(chain, 'a', { follow: 'both', ...options })).toContain(
      'a > b > c > d'
    )
    expect(followEdges(chain, 'a', { follow: 'outgoing', ...options })).toBe(
      'No path from a to d along outgoing edges.'
    )
    expect(() =>
      followEdges(chain, 'alp', { follow: 'both', steps: 1 })
    ).toThrow('There is no node "alp". Similar: a.')
  })

  it('describes a graph that the assistant did not write', () => {
    expect(describeGraph(chain)).toBe('4 nodes, 3 edges.')
    expect(listEdges(chain)).toBe('Edges: a -> b; b -> c (uses); d -> c')
  })
})

describe('files', () => {
  let folder: string
  const file = async (name: string, text: string) => {
    const target = path.join(folder, name)
    await writeFile(target, text)
    return target
  }
  beforeAll(async () => {
    folder = await mkdtemp(path.join(tmpdir(), 'graphspotlight-test-'))
  })

  it('reads a table and JSON with attributes', async () => {
    const table = await readGraphFile({
      path: await file('calls.csv', 'from,to\nweb,api\napi,db')
    })
    expect(table.graph).toMatchObject({ title: 'calls.csv' })
    expect(table.graph.nodes).toHaveLength(3)

    const json = await file(
      'team.json',
      JSON.stringify({
        nodes: [
          { id: 'a', team: 'Red', load: 3 },
          { id: 'b', team: 'Blue', load: 1 }
        ],
        edges: [{ source: 'a', target: 'b' }]
      })
    )
    const { graph, notes } = await readGraphFile({
      path: json,
      size_by: 'load'
    })
    expect(graph.nodes[0]).toEqual({
      id: 'a',
      label: 'a',
      group: 'Red',
      size: 3,
      details: 'team: Red\nload: 3'
    })
    expect(notes.join()).toContain('team, load')
    await expect(
      readGraphFile({ path: json, color_by: 'nope' })
    ).rejects.toThrow('the nodes have no attribute "nope"')
  })

  it('does not contact other computers', () => {
    for (const file of ['\\\\host\\share\\a.csv', '//host/share/a.csv'])
      expect(isRemote(file)).toBe(true)
    for (const file of [
      '/tmp/a.csv',
      'C:\\data\\a.csv',
      '\\\\wsl.localhost\\Ubuntu\\a.csv',
      '\\\\wsl$\\Ubuntu\\a.csv'
    ])
      expect(isRemote(file)).toBe(false)
  })

  it('refuses other files without quoting them', async () => {
    await expect(
      readGraphFile({ path: await file('.env', 'SECRET=1') })
    ).rejects.toThrow('This tool reads')
    await expect(
      readGraphFile({ path: await file('broken.json', '{"secret": 1') })
    ).rejects.toThrow(/^No graph found(?!.*secret)/s)
    await expect(
      readGraphFile({ path: path.join(folder, 'missing.csv') })
    ).rejects.toThrow('There is no file at')
  })
})

it('puts the graph into a page without letting its text become markup', () => {
  const graph = readGraph({
    title: '</title><script>alert(1)</script>',
    nodes: [{ id: 'a', label: '</script><img src=x>' }]
  })
  const page = createPage('<head><title>Graph</title></head>', {
    id: '1',
    graph
  })
  expect(page.match(/<\/?script/g)).toHaveLength(2)
  expect(page).not.toContain('<img')
})
