import { useMemo, useState } from 'react'
import { GRAPHORA_NODE_SIZE_ATTRIBUTE } from '@graphspotlight/core'
import { createTreeLayout } from '@graphspotlight/layouts'
import { Graph, type RawGraph } from '@graphspotlight/react'
import type { CanvasNodeVisual } from '@graphspotlight/renderer'
import { useLook, type Tone } from './look'

const example = `Birthday party
  Guests
    Send invites
    Collect replies
  Food
    Bake cake
    Order pizza
    Buy drinks
  Garden
    Hang lights
    Borrow chairs
    Build playlist`

interface Item {
  depth: number
}

/** Indented lines become a tree: two spaces make a line a child. */
function outlineToGraph(text: string): RawGraph<Item> {
  const nodes: RawGraph<Item>['nodes'][number][] = []
  const edges: { id: string; source: string; target: string }[] = []
  const parents: string[] = []
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    const indent = line.length - line.trimStart().length
    const depth = Math.min(Math.ceil(indent / 2), parents.length)
    const id = 'line-' + String(nodes.length).padStart(3, '0')
    const label = line.trim()
    nodes.push({
      id,
      label,
      data: { depth },
      attributes: {
        [GRAPHORA_NODE_SIZE_ATTRIBUTE]: {
          width: 32 + label.length * 8,
          height: 36
        }
      }
    })
    const parent = parents[depth - 1]
    if (parent) edges.push({ id: 'to-' + id, source: parent, target: id })
    parents.splice(depth, parents.length, id)
  }
  return { nodes, edges }
}

const layout = createTreeLayout<Item>({
  direction: 'LR',
  levelGap: 70,
  nodeGap: 14
})
const tones: Tone[] = ['violet', 'blue', 'teal', 'amber']

export function TypedOutline() {
  const look = useLook()
  const [text, setText] = useState(example)
  const graph = useMemo(() => outlineToGraph(text), [text])
  const styleRules = useMemo(
    () => ({
      nodes: tones.map((tone, depth) => ({
        id: 'depth-' + depth,
        when: (node: { data?: Item }) =>
          Math.min(node.data!.depth, tones.length - 1) === depth,
        appearance: {
          node: { ...look.tones[tone], shape: 'rounded-rect' as const },
          label: { visible: false }
        }
      })),
      edges: [
        {
          id: 'branch',
          appearance: {
            edge: {
              shape: 'curve-horizontal' as const,
              endMarker: { shape: 'none' as const }
            }
          }
        }
      ]
    }),
    [look]
  )

  // Write each line inside its box instead of below it.
  const visuals = useMemo(
    () => ({
      node: (): CanvasNodeVisual<Item> => ({
        bounds: ({ size: { width, height } }) => ({
          minX: -width / 2,
          minY: -height / 2,
          maxX: width / 2,
          maxY: height / 2
        }),
        draw(context, { node }) {
          context.font = '600 14px Inter, system-ui, sans-serif'
          context.textAlign = 'center'
          context.textBaseline = 'middle'
          context.fillStyle = look.theme.label.fill
          context.fillText(node.label ?? '', 0, 1)
        },
        hitTest: () => false
      })
    }),
    [look]
  )

  return (
    <div className="split">
      <Graph
        className="surface"
        ariaLabel="The outline as a tree"
        graph={graph}
        layout={layout}
        layoutOptions={{ measureNodes: { padding: 0 } }}
        visuals={visuals}
        fitToViewOnLayout={{ padding: 28, extent: 'rendered', maxZoom: 1.4 }}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
      />
      <aside>
        <label htmlFor="outline">Your list</label>
        <textarea
          id="outline"
          rows={16}
          spellCheck={false}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </aside>
    </div>
  )
}
