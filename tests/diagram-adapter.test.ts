import { describe, expect, it } from 'vitest'
import {
  createGraphStore,
  GRAPHORA_EDGE_GROUPS_ATTRIBUTE
} from '@graphspotlight/core'
import {
  parseDot,
  parseMermaid,
  type DiagramResult
} from '@graphspotlight/adapter-diagram'
import { createGraphEngine } from '@graphspotlight/engine'

const STYLE = 'graphora:style'

function open(result: DiagramResult) {
  if (!result.ok) throw Error(JSON.stringify(result.issues))
  const { graph, groups, ...rest } = result.document
  // What the reader returns must always load, together with its groups.
  createGraphStore(graph)
  const engine = createGraphEngine({ graph })
  expect(engine.setViewGroups({ groups })).toMatchObject({ ok: true })
  engine.destroy()
  return {
    ...rest,
    graph,
    groups,
    issues: result.issues,
    messages: result.issues.map(({ message }) => message),
    nodes: new Map(graph.nodes.map((node) => [String(node.id), node])),
    edges: graph.edges!.map(
      ({ source, target, directed, label }) =>
        `${source} ${directed ? '>' : '-'} ${target}${label ? ` (${label})` : ''}`
    ),
    style: (index: number) => graph.edges![index]!.attributes?.[STYLE],
    members: Object.fromEntries(
      groups.map(({ label, nodeIds }) => [label, nodeIds])
    )
  }
}
const mermaid = (body: string) => open(parseMermaid(`flowchart LR\n${body}`))
const dot = (body: string) => open(parseDot(`digraph {\n${body}\n}`))
const problem = (result: DiagramResult) => {
  if (result.ok) throw Error('Expected a failure')
  return result.issues[0]!
}

describe('Mermaid flowcharts', () => {
  it('reads every kind of link', () => {
    const { edges, style, messages } = mermaid(`A-->B
A --- B
A -- some text --> B
A -->|"q | p"| B
A -. dotted .-> B
A == thick ==> B
A <--> B
A --o B
A x--x B
A ----> B & C
A
--> D --> E
A ~~~ E`)
    expect(edges).toEqual([
      'A > B',
      'A - B',
      'A > B (some text)',
      'A > B (q | p)',
      'A > B (dotted)',
      'A > B (thick)',
      'A > B',
      'A > B',
      'A > B',
      'A > B',
      'A > C',
      'A > D',
      'D > E'
    ])
    expect(style(4)).toEqual({ strokeDash: [3, 4] })
    expect(style(5)).toEqual({ strokeWidth: 3 })
    expect(style(6)).toMatchObject({ startMarker: { shape: 'triangle' } })
    expect(style(7)).toMatchObject({ endMarker: { shape: 'circle' } })
    expect(messages).toEqual([
      'A cross at the end of a link is drawn as a bar.',
      'Invisible links only move nodes in Mermaid and are left out.'
    ])
  })

  it('separates names from links like Mermaid does', () => {
    expect(mermaid('a-b.c/d-->end1\nA---oB\nA&B-->x_y').edges).toEqual([
      'a-b.c/d > end1',
      'A > B',
      'A&B > x_y'
    ])
  })

  it('reads shapes and labels', () => {
    const { nodes, issues } = mermaid(`a[Box] --> b(Round) --> c([Pill])
d((Circle)) --> e{Choice} --> f{{Hex}}
g[("Orders<br/>of #quot;today#quot; &amp; #9829;")]
h["\`**bold** and _soft_\`"]
i["fa:fa-user Person"]
j@{ shape: tri, label: "Up, down" }
k@{
  shape: doc
  label: "Two
lines"
}
l[/Slanted/]
m`)
    expect(
      [...nodes.values()].map(({ label, attributes }) => [
        label,
        (attributes?.[STYLE] as { shape?: string } | undefined)?.shape
      ])
    ).toEqual([
      ['Box', 'square'],
      ['Round', 'rounded-rect'],
      ['Pill', 'pill'],
      ['Circle', 'circle'],
      ['Choice', 'diamond'],
      ['Hex', 'hexagon'],
      ['Orders\nof "today" & ♥', 'pill'],
      ['bold and soft', 'square'],
      ['Person', 'square'],
      ['Up, down', 'triangle'],
      ['Two\nlines', 'square'],
      ['Slanted', 'square'],
      ['m', undefined]
    ])
    expect(nodes.get('g')!.data).toEqual({ shape: 'cyl' })
    expect(issues[0]).toEqual({
      code: 'DIAGRAM_CHANGED',
      message: 'The shape "cyl" is drawn as pill.',
      severity: 'info',
      line: 4
    })
  })

  it('reads nested subgraphs and keeps a node in one of them', () => {
    const { members, groups } = mermaid(`subgraph outer [Whole shop]
  a --> b
  subgraph "Data store"
    b --> c
  end
end
subgraph other
  c --> d
end`)
    expect(members).toEqual({
      'Whole shop': ['a'],
      'Data store': ['b', 'c'],
      other: ['d']
    })
    expect(groups[1]!.parentId).toBe('outer')
  })

  it('ends links to a subgraph at its box', () => {
    const { edges, graph, members, nodes, issues } = mermaid(`a -->|buys| shop
subgraph shop [Shop]
  b --> c --> d
  subgraph inner
    e
  end
end
subgraph empty
end
empty --> a
shop ==> empty
shop --> inner2
subgraph inner2
  f
end`)
    // An edge enters at the start of the flow in a group and leaves at its end.
    expect(edges).toEqual([
      'a > b (buys)',
      'b > c',
      'c > d',
      'empty > a',
      'd > empty',
      'd > f'
    ])
    const groups = graph.edges!.map(
      ({ attributes }) => attributes?.[GRAPHORA_EDGE_GROUPS_ATTRIBUTE]
    )
    expect(groups).toEqual([
      { target: 'shop' },
      undefined,
      undefined,
      undefined,
      { source: 'shop' },
      { source: 'shop', target: 'inner2' }
    ])
    expect(graph.edges![4]!.attributes![STYLE]).toBeDefined()
    expect(graph.edges![0]).toMatchObject({ id: 'a-shop', label: 'buys' })
    expect(members).toEqual({
      Shop: ['b', 'c', 'd'],
      inner: ['e'],
      inner2: ['f']
    })
    expect(nodes.has('shop')).toBe(false)
    expect(issues).toEqual([])
  })

  it('keeps a node for a group that is linked to its own content', () => {
    const { edges, members, nodes, issues } = mermaid(`subgraph shop [Shop]
  b --> shop
end
a --> shop`)
    expect(edges).toEqual(['b > shop', 'a > shop'])
    expect(members).toEqual({ Shop: ['shop', 'b'] })
    expect(nodes.get('shop')!.label).toBe('Shop')
    expect(issues).toMatchObject([{ code: 'DIAGRAM_CHANGED', line: 3 }])
  })

  it('applies classes, styles and link styles in order', () => {
    const { nodes, style, messages } = mermaid(`a:::hot --> b
b ~~~ c
b --> c
classDef default fill:#eee
classDef hot fill:#f96,stroke:rgb(1, 2, 3),color:white
class b hot
style b fill:red,stroke-width:4px
linkStyle 2 stroke:blue,stroke-dasharray:5 5
linkStyle 9 stroke:blue`)
    expect(nodes.get('a')).toMatchObject({
      data: { class: 'hot' },
      attributes: { [STYLE]: { fill: '#f96', stroke: 'rgb(1, 2, 3)' } }
    })
    expect(nodes.get('b')!.attributes![STYLE]).toMatchObject({
      fill: 'red',
      strokeWidth: 4
    })
    expect(nodes.get('c')!.attributes![STYLE]).toEqual({ fill: '#eee' })
    expect(style(1)).toEqual({ stroke: 'blue', strokeDash: [5, 5] })
    expect(messages).toContain('The style "color:white" is not applied.')
    expect(messages).toContain('There is no link with the number 9.')
  })

  it('takes over safe addresses only', () => {
    const { nodes, messages } = mermaid(`a & b & c
click a "https://example.com/a" "Open it" _blank
click b href "javascript:alert(1)"
click c run "Tip"`)
    expect(nodes.get('a')!.data).toEqual({
      link: 'https://example.com/a',
      tooltip: 'Open it'
    })
    expect(nodes.get('b')!.data).toBeUndefined()
    expect(nodes.get('c')!.data).toEqual({ tooltip: 'Tip' })
    expect(messages).toHaveLength(2)
  })

  it('names edges by their ends, or as the diagram does', () => {
    const { graph, issues } = mermaid(`a --> b
a --> b
a main@--> b
main@{ animate: true }`)
    expect(graph.edges!.map(({ id }) => id)).toEqual(['a-b', 'a-b-2', 'main'])
    expect(graph.nodes).toHaveLength(2)
    expect(issues).toHaveLength(1)
  })

  it('reads the directions of subgraphs apart from that of the diagram', () => {
    const result = parseMermaid(`flowchart TB
subgraph kitchen
  direction LR
  dough --> oven
  subgraph ovens
    direction BT
    oven
  end
end
subgraph empty
  direction LR
end
kitchen2 --> dough`)
    if (!result.ok) throw new Error('not read')
    expect(result.document.direction).toBe('TB')
    // An empty subgraph is a node.
    expect(result.document.groupDirections).toEqual({
      kitchen: 'LR',
      ovens: 'BT'
    })
    expect(result.issues).toEqual([])
    expect(parseMermaid('flowchart LR\nsubgraph a\nb\nend')).not.toHaveProperty(
      'document.groupDirections'
    )
  })

  it('skips settings and comments without moving lines', () => {
    const { title, direction, lines, messages } = open(
      parseMermaid(`---
title: "My shop"
config:
  look: classic
---
%%{init: {
  "theme": "dark" }}%%
%% a comment
graph BT; a --> b %% another
accDescr { several
lines }
  b --> c`)
    )
    expect({ title, direction }).toEqual({ title: 'My shop', direction: 'BT' })
    expect(lines.edges.get('a-b')).toBe(9)
    expect(lines.edges.get('b-c')).toBe(12)
    expect(lines.nodes.get('b')).toEqual([9, 12])
    expect(messages).toEqual(['Mermaid settings and themes are not applied.'])
  })

  it('reports every mistake, or leaves the statements out', () => {
    const text = 'graph TD\na --> b\nb -->\n\nc[open\nd e\nsubgraph x\n  f'
    const result = parseMermaid(text)
    expect(result.ok).toBe(false)
    expect(result.issues.map(({ line, code }) => [line, code])).toEqual([
      [5, 'DIAGRAM_SYNTAX'],
      [6, 'DIAGRAM_SYNTAX'],
      [7, 'DIAGRAM_SYNTAX']
    ])
    const lenient = open(parseMermaid(text, { skipInvalidStatements: true }))
    expect(lenient.edges).toEqual(['a > b'])
    expect(lenient.members).toEqual({ x: ['f'] })
    expect(lenient.issues).toHaveLength(3)
  })

  it('refuses other diagrams and texts', () => {
    expect(problem(parseMermaid('sequenceDiagram\nA->>B: Hi'))).toMatchObject({
      code: 'DIAGRAM_TYPE',
      message: expect.stringContaining('sequenceDiagram')
    })
    expect(problem(parseMermaid('a --> b')).code).toBe('DIAGRAM_SYNTAX')
    expect(problem(parseMermaid('')).code).toBe('DIAGRAM_SYNTAX')
  })
})

describe('Graphviz files', () => {
  it('reads chains, node lists, subgraph ends and ports', () => {
    const { edges, graph } = dot(`a -> b -> c [label="x"]
a, b -> d
{ a b } -> { c; d }
"two words":p:n -> -1.5`)
    expect(edges).toEqual([
      'a > b (x)',
      'b > c (x)',
      'a > d',
      'b > d',
      'a > c',
      'a > d',
      'b > c',
      'b > d',
      'two words > -1.5'
    ])
    expect(graph.edges!.at(-1)!.data).toEqual({ tailport: 'p:n' })
  })

  it('applies defaults to later nodes of the same block', () => {
    const { nodes } = dot(`a
node [team=Web]
b
subgraph { node [team=Data]; c; a }
d [team=""]
e`)
    expect([...nodes.values()].map(({ data }) => data?.team)).toEqual([
      undefined,
      'Web',
      'Data',
      undefined,
      'Web'
    ])
  })

  it('ends edges at clusters, as in Graphviz', () => {
    const text = `subgraph cluster_a { a; b }
c -> a [lhead=cluster_a]
b -> c [ltail=cluster_a]
a -> b [lhead=cluster_a]`
    const groups = ({ graph }: ReturnType<typeof dot>) =>
      graph.edges!.map(
        ({ attributes }) => attributes?.[GRAPHORA_EDGE_GROUPS_ATTRIBUTE]
      )
    expect(groups(dot(`compound=true\n${text}`))).toEqual([
      { target: 'cluster_a' },
      { source: 'cluster_a' },
      undefined
    ])
    expect(groups(dot(text))).toEqual([undefined, undefined, undefined])
  })

  it('reads clusters and plain subgraphs', () => {
    const { members, groups } = dot(`subgraph cluster_a {
  label="Shop"
  a
  subgraph helper { subgraph cluster_b { label=<<b>Data</b>> b } }
}
subgraph { rank=same; c; a }
subgraph marked { cluster=true; d }`)
    expect(members).toEqual({ Shop: ['a'], Data: ['b'], marked: ['d'] })
    expect(groups[1]!.parentId).toBe('cluster_a')
  })

  it('reads labels in every form', () => {
    const { nodes } = dot(`a [label="One\\nTwo\\l \\"x\\""]
b [label="\\N in \\G"]
c [label=<<table><tr><td>Left</td><td>Right &amp; up</td></tr><tr><td>Down</td></tr></table>>]
d [shape=record, label="{<in> In | Out \\| x}"]
e [label="long" + "er"]
f [label=""]
g`)
    expect([...nodes.values()].map(({ label }) => label)).toEqual([
      'One\nTwo\n"x"',
      'b in',
      'Left Right & up\nDown',
      'In\nOut | x',
      'longer',
      undefined,
      'g'
    ])
  })

  it('reads shapes, colors, lines and arrowheads', () => {
    const { nodes, edges, style, messages } =
      dot(`a [shape=box, style="rounded,filled", fillcolor=lightblue2, color=gray]
b [fillcolor=red, color="0.0 1.0 1.0", penwidth=3]
a -> b [style=dashed, color="red:blue", arrowhead=odot]
a -> b [dir=both, arrowtail=tee]
a -> b [dir=none]
a -> b [style=invis]`)
    expect(nodes.get('a')!.attributes![STYLE]).toEqual({
      shape: 'rounded-rect',
      fill: 'lightblue',
      stroke: '#c0c0c0'
    })
    expect(nodes.get('b')!.attributes![STYLE]).toEqual({
      stroke: '#ff0000',
      strokeWidth: 3
    })
    expect(style(0)).toMatchObject({
      stroke: 'red',
      strokeDash: [7, 5],
      endMarker: { shape: 'circle', hollow: true }
    })
    expect(style(1)).toMatchObject({ startMarker: { shape: 'bar' } })
    expect(style(2)).toMatchObject({ endMarker: { shape: 'none' } })
    expect(edges).toHaveLength(3)
    expect(messages).toEqual([
      'The color "lightblue2" is drawn as "lightblue".',
      'The attribute "fillcolor" of nodes is not applied.',
      'Only the first color of a list is used.',
      'Invisible edges only move nodes in Graphviz and are left out.'
    ])
  })

  it('reads the arrowheads of data models and class diagrams', () => {
    const { style, messages } = dot(`a -> b [arrowhead=crow]
a -> b [arrowhead=empty]
a -> b [arrowhead=ediamond]
a -> b [arrowhead=vee]
a -> b [arrowhead=open]
a -> b [arrowhead=obox]
a -> b [arrowhead=olnormal]
a -> b [arrowhead=teetee]`)
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((edge) => style(edge))).toMatchObject([
      { endMarker: { shape: 'crow-many' } },
      { endMarker: { shape: 'triangle', hollow: true } },
      { endMarker: { shape: 'diamond', hollow: true } },
      { endMarker: { shape: 'custom', points: { length: 4 } } },
      { endMarker: { shape: 'open-arrow' } },
      { endMarker: { shape: 'custom', hollow: true } },
      { endMarker: { shape: 'triangle', hollow: true } },
      { endMarker: { shape: 'triangle' } }
    ])
    expect(messages).toEqual([
      'The arrow "olnormal" is drawn as hollow triangle.',
      'The arrow "teetee" is drawn as triangle.'
    ])
  })

  it('keeps own values, addresses and positions', () => {
    const { nodes, graph, title, direction, issues } = open(
      parseDot(`/* made by a build */
digraph deps {
  graph [bb="0,0,100,200", rankdir=RL, label="Build \\G"]
# a preprocessor line
  a [owner="Mara", __proto__="x", URL="/a.html", fontname=Arial, pos="10,20"]
  b [href="javascript:x()", fontname=Arial, pos="30,40!"]
  a -> b [weight=3, minlen=2] // done
}`)
    )
    expect({ title, direction }).toEqual({
      title: 'Build deps',
      direction: 'RL'
    })
    const a = nodes.get('a')!
    expect(Object.entries(a.data!)).toEqual([
      ['owner', 'Mara'],
      ['__proto__', 'x'],
      ['link', '/a.html']
    ])
    expect(a.position).toEqual({ x: 10, y: -20 })
    expect(nodes.get('b')!.data).toBeUndefined()
    expect(graph.edges![0]!.data).toEqual({ weight: '3' })
    expect(issues).toContainEqual({
      code: 'DIAGRAM_UNSUPPORTED',
      message: 'The attribute "fontname" of nodes is not applied.',
      severity: 'info',
      line: 5,
      count: 2
    })
  })

  it('counts positions in inches without a bounding box', () => {
    const { nodes } = open(parseDot('graph { a [pos="1,2"] }'))
    expect(nodes.get('a')!.position).toEqual({ x: 72, y: -144 })
  })

  it('merges the edges of strict graphs and edges with the same key', () => {
    const strict = open(parseDot('strict graph { a -- b [x=1]; b -- a [y=2] }'))
    expect(strict.edges).toEqual(['a - b'])
    expect(strict.graph.edges![0]!.data).toEqual({ x: '1', y: '2' })
    expect(dot('a -> b [key=1]; a -> b [key=1]; a -> b').edges).toHaveLength(2)
  })

  it('names the place of a mistake', () => {
    for (const [text, line, column] of [
      ['digraph {\n  a -- b\n}', 2, 5],
      ['graph {\n  a -> b\n}', 2, 5],
      ['digraph {\n  a -> \n}', 3, 1],
      ['digraph {\n  a [label="x]\n}', 2, 12],
      ['digraph {\n  a\n', 1, 9],
      ['a -> b', 1, 1],
      ['', 1, 1]
    ] as const)
      expect(problem(parseDot(text))).toMatchObject({
        code: 'DIAGRAM_SYNTAX',
        severity: 'error',
        line,
        column
      })
    const two = open(parseDot('digraph { a } digraph { b }'))
    expect(two.nodes.size).toBe(1)
    expect(two.messages).toEqual(['Only the first graph of the file is read.'])
  })
})

describe('Limits', () => {
  it('stops at each limit, also while leaving out mistakes', () => {
    const lenient = { skipInvalidStatements: true }
    for (const result of [
      parseMermaid('graph TD\na-->b-->c', { maxNodes: 2, ...lenient }),
      parseMermaid('graph TD\na-->b-->a', { maxEdges: 1 }),
      parseMermaid('graph TD\na', { maxCharacters: 5 }),
      parseDot(`digraph { ${'{'.repeat(50_000)}`)
    ])
      expect(problem(result).code).toBe('DIAGRAM_LIMIT')
    const names = (letter: string) =>
      Array.from({ length: 1000 }, (_, i) => letter + i).join(' ')
    expect(
      problem(parseDot(`digraph { {${names('a')}} -> {${names('b')}} }`)).code
    ).toBe('DIAGRAM_LIMIT')
  })

  it('counts repeated notices once and says when some are missing', () => {
    const result = parseDot(
      'digraph { a [fontsize=1, margin=1]; b [fontsize=2] }',
      { maxIssues: 1 }
    )
    expect(result).toMatchObject({
      ok: true,
      issues: [{ count: 2 }],
      issuesTruncated: true
    })
  })

  it('refuses unknown and wrong options', () => {
    for (const options of [
      { maxNodes: 0 },
      { maxNode: 1 },
      { skipInvalidStatements: 1 },
      null
    ])
      expect(problem(parseMermaid('graph TD\na', options as never)).code).toBe(
        'DIAGRAM_OPTIONS'
      )
    expect(
      problem(parseDot('graph {}', { skipInvalidStatements: true } as never))
        .code
    ).toBe('DIAGRAM_OPTIONS')
    expect(problem(parseDot(undefined as never)).code).toBe('DIAGRAM_OPTIONS')
  })
})

describe('Texts made to keep the reader busy', () => {
  // Each took between seconds and minutes while time grew faster than length.
  const many = (part: string, count = 80_000) => part.repeat(count)
  const texts: Record<string, string> = {
    'an open link text': `a -->|${many(' ')}`,
    'spaces in a link text': `a -- ${many(' ')}x`,
    'dots in a link text': `a -. x${many('.')}`,
    'open settings': many('%%{'),
    'many settings': many('%%{}%%\n'),
    'open brackets': many('a(\n'),
    'open descriptions': many('accDescr {\n'),
    'open details': `a@{x:${many(' ')}`,
    'short statements': many('a;'),
    'a chain without spaces': `a${many('-->a')}`,
    'one node in many styles': `style ${many('a,')} fill:red`,
    'a long width': `a\nstyle a stroke-width:${many('1')}x`,
    'a long color': `a\nstyle a fill:rgb(${many('1')}`,
    'open comments in a label': `a["${many('<!--')}"]`,
    'open bold text': `a["\`${many('**a ')}\`"]`,
    'styles for all links': many('a-->b\n', 5000).concat(
      many('linkStyle default stroke:red\n', 5000)
    )
  }
  it.each(Object.entries(texts))('Mermaid: %s', (_, text) => {
    const start = performance.now()
    parseMermaid(`graph TD\n${text}`, { skipInvalidStatements: true })
    expect(performance.now() - start).toBeLessThan(2000)
  })

  it('limits what lists and defaults stand for', () => {
    const names = (letter: string, length = 0) =>
      Array.from({ length: 200 }, (_, i) => letter + i + many('x', length))
    const start = performance.now()
    for (const result of [
      parseMermaid(
        `graph TD\n${many('a & ', 9000)}a ~~~ ${many('b & ', 9000)}b`
      ),
      parseMermaid(
        `graph TD\n${names('a', 900).join(' & ')} --> ${names('b', 900).join(' & ')}`
      ),
      parseDot(
        `strict digraph { ${many('a,', 9000)}a -> ${many('b,', 9000)}b }`
      ),
      parseDot(
        `digraph { node [label="${many('x', 400_000)}"] ${names('n').join(' ')} }`
      ),
      parseMermaid(`graph TD\n${many('subgraph x\n', 201)}`)
    ])
      expect(problem(result).code).toBe('DIAGRAM_LIMIT')
    expect(performance.now() - start).toBeLessThan(5000)
  })

  it('returns a result for one very long word', () => {
    const length = 6_000_000
    expect(
      open(parseMermaid(`graph TD\n${many('a', length)}`)).nodes.size
    ).toBe(1)
    expect(mermaid(`a\nstyle a fill:${many('b', length)}`).issues).toHaveLength(
      1
    )
    expect(dot(`${many('//\n', length / 3)}a`).nodes.size).toBe(1)
  })
})
