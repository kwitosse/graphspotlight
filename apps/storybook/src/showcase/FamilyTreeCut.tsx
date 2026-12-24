import { useMemo, useState } from 'react'
import type { GraphEdgeAnchorResolver } from '@graphspotlight/engine'
import { Graph } from '@graphspotlight/react'
import { useLook, type Tone } from './look'

type Tree = string | { age: number; parts: [Tree, Tree] }
const join = (age: number, a: Tree, b: Tree): Tree => ({ age, parts: [a, b] })

// Rough age of the last common ancestor, in millions of years.
const cats = join(11, 'Cat', 'Lion')
const dogs = join(12, 'Dog', 'Fox')
const farm = join(62, 'Cow', 'Pig')
const primates = join(6, 'Human', 'Chimp')
const mammals = join(
  94,
  join(87, primates, 'Mouse'),
  join(78, join(55, cats, dogs), farm)
)
const landAnimals = join(320, mammals, join(80, 'Hen', 'Duck'))
const animals = join(430, join(350, landAnimals, 'Frog'), 'Cod')

// The square root keeps recent and ancient branches readable on one scale.
const height = (age: number) => -Math.sqrt(age) * 17
const tones: Tone[] = ['blue', 'amber', 'violet', 'teal', 'red']

const leavesOf = (tree: Tree): string[] =>
  typeof tree === 'string' ? [tree] : tree.parts.flatMap(leavesOf)
const names = leavesOf(animals)

/** Every branch that lies completely below the cut is one group. */
function groupsAt(cut: number, tree: Tree = animals): string[][] {
  return typeof tree === 'string' || tree.age <= cut
    ? [leavesOf(tree)]
    : tree.parts.flatMap((part) => groupsAt(cut, part))
}

type Item = { leaves: string[] }
type Node = { id: string; label?: string; position: { x: number; y: number } }
const nodes: (Node & { data: Item })[] = []
const edges: { id: string; source: string; target: string; data: Item }[] = []
function place(tree: Tree): Node {
  const leaves = leavesOf(tree)
  let node: Node
  if (typeof tree === 'string') {
    const index = names.indexOf(tree)
    // Every other leaf hangs lower, so that names have room.
    const position = { x: index * 60, y: index % 2 ? 60 : 0 }
    node = { id: tree, label: tree, position }
  } else {
    const [a, b] = tree.parts.map(place)
    const x = (a.position.x + b.position.x) / 2
    node = { id: leaves.join('+'), position: { x, y: height(tree.age) } }
    for (const child of [a, b])
      edges.push({
        id: child.id + ' in ' + node.id,
        source: node.id,
        target: child.id,
        data: { leaves: nodes.find(({ id }) => id === child.id)!.data.leaves }
      })
  }
  nodes.push({ ...node, data: { leaves } })
  return node
}
place(animals)

/** Branches run sideways first and then straight down. */
const elbow: GraphEdgeAnchorResolver = ({ edge, source, target }) =>
  edge.id === 'cut'
    ? null
    : {
        source: source.position,
        waypoints: [{ x: target.position.x, y: source.position.y }]
      }

export function AnimalGroups() {
  const look = useLook()
  // The slider moves evenly along the drawn scale.
  const [step, setStep] = useState(12.2)
  const cut = Math.round(step * step)
  const groups = useMemo(() => groupsAt(cut), [cut])

  const graph = useMemo(() => {
    const line = { y: height(cut), data: { leaves: [] } }
    return {
      nodes: [
        ...nodes,
        { id: 'cut-start', position: { x: -40, y: line.y }, data: line.data },
        { id: 'cut-end', position: { x: 760, y: line.y }, data: line.data }
      ],
      edges: [
        ...edges,
        {
          id: 'cut',
          source: 'cut-start',
          target: 'cut-end',
          data: line.data
        }
      ]
    }
  }, [cut])

  const styleRules = useMemo(() => {
    const shared = groups.filter(({ length }) => length > 1)
    const toneOf = ({ leaves }: Item) => {
      const index = shared.findIndex((group) =>
        leaves.every((leaf) => group.includes(leaf))
      )
      const known = leaves.length > 0 && index >= 0
      return look.tones[known ? tones[index % tones.length] : 'gray']
    }
    return {
      nodes: [
        {
          id: 'group',
          appearance: (node: { label?: string; data?: Item }) => ({
            node: {
              ...toneOf(node.data!),
              radius: node.label ? 17 : 3,
              visible: node.data!.leaves.length > 0
            }
          })
        }
      ],
      edges: [
        {
          id: 'branch',
          appearance: (edge: { id: string | number; data?: Item }) =>
            edge.id === 'cut'
              ? {
                  edge: {
                    stroke: look.tones.red.stroke,
                    strokeDash: [7, 6],
                    strokeWidth: 2,
                    arrow: { end: false }
                  }
                }
              : {
                  edge: {
                    stroke: toneOf(edge.data!).stroke,
                    strokeWidth: 2.5,
                    arrow: { end: false }
                  }
                }
        }
      ]
    }
  }, [look, groups])

  return (
    <>
      <div className="toolbar">
        <label>
          Cut at
          <input
            type="range"
            min={2}
            max={21}
            step={0.1}
            value={step}
            aria-valuetext={cut + ' million years'}
            onChange={(event) => setStep(event.target.valueAsNumber)}
          />
          <output>{cut} million years</output>
        </label>
      </div>
      <Graph
        className="surface"
        ariaLabel="Family tree of thirteen animals"
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={null}
        edgeAnchors={elbow}
        theme={look.theme}
        styleRules={styleRules}
        interactive={false}
        fitToViewOnLayout={{ padding: 28, extent: 'rendered' }}
      />
      <p className="status" role="status">
        {groups.length} groups: {groups.map((g) => g.join(', ')).join('; ')}
      </p>
    </>
  )
}
