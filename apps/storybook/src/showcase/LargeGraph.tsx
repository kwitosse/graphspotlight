import { useMemo, useState } from 'react'
import { Graph, type RawGraph } from '@graphspotlight/react'
import { createGraphRenderer } from '@graphspotlight/renderer-webgl'
import { Choice } from '../Example'
import { useLook, type Tone } from './look'

// Name, color, share of all articles and place of each topic.
const topics: [string, Tone, share: number, x: number, y: number][] = [
  ['Science', 'blue', 0.18, 0, 0],
  ['Geography', 'teal', 0.15, -1.15, -0.1],
  ['History', 'amber', 0.14, 1.12, 0.1],
  ['Music', 'violet', 0.11, -0.6, 0.85],
  ['Sports', 'red', 0.1, 0.62, -0.85],
  ['Film', 'violet', 0.09, 0.5, 0.88],
  ['Nature', 'teal', 0.08, -0.55, -0.85],
  ['Technology', 'blue', 0.06, 1.75, -0.6],
  ['Politics', 'red', 0.05, -1.8, 0.6],
  ['Art', 'amber', 0.04, -1.75, -0.7]
]
const sizes = [2000, 5000, 10000] as const

// A phone squeezes the map to fit.
const narrow = matchMedia('(max-width: 42rem)').matches

/** Sample articles in one disk per topic, each linked to an earlier one. */
function createArticles(count: number): RawGraph<{ topic: number }> {
  const spread = Math.sqrt(count) * 6.4
  const [wide, high] = narrow ? [0.7 * spread, 1.5 * spread] : [spread, spread]
  const nodes = topics.flatMap(([topic, , share, x, y], index) =>
    Array.from({ length: Math.round(count * share) }, (_, i) => {
      const distance = Math.sqrt(i + 4) * (6 + 0.7 * Math.sin(i * 7.3))
      return {
        id: topic + ' ' + i,
        label: i ? undefined : topic,
        data: { topic: index },
        position: {
          x: x * wide + Math.cos(i * 2.39996) * (i && distance),
          y: y * high + Math.sin(i * 2.39996) * (i && distance)
        }
      }
    })
  )
  const edges = topics.flatMap(([topic, , share], index) =>
    Array.from({ length: Math.round(count * share) - 1 }, (_, k) => {
      const i = k + 1
      // Now and then an article refers to another topic.
      const other = topics[(index + 1 + (i % 5)) % topics.length]![0]
      const target =
        i % 40 ? topic + ' ' + Math.floor(i / 5) : other + ' ' + (i % 80)
      const source = topic + ' ' + i
      return { id: source + ' > ' + target, source, target, directed: false }
    })
  )
  return { nodes, edges }
}

const fit = { padding: 36 }
// The app that uses this needs @graphspotlight/renderer-webgl as well.
const createRenderer = () =>
  createGraphRenderer<{ topic: number }>({
    renderer: 'webgl',
    labels: { mode: 'all', minZoom: 0 }
  })

export function ArticleUniverse() {
  const look = useLook()
  const [count, setCount] = useState<number>(5000)
  const graph = useMemo(() => createArticles(count), [count])
  const styleRules = useMemo(
    () => ({
      nodes: topics.map(([topic, tone], index) => ({
        id: topic,
        when: (node: { data?: { topic: number } }) =>
          node.data?.topic === index,
        appearance: (node: { label?: string }) => ({
          node: {
            fill: look.tones[tone].stroke,
            strokeWidth: 0,
            radius: node.label ? 12 : 3.6
          },
          label: { fontSize: 16, fontWeight: '700' }
        })
      })),
      edges: [
        {
          id: 'link',
          appearance: { edge: { strokeWidth: 0.6, opacity: 0.35 } }
        }
      ]
    }),
    [look]
  )

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Articles"
          options={sizes.map((value) => ({
            value,
            label: value.toLocaleString('en')
          }))}
          value={count}
          onChange={setCount}
        />
      </div>
      <Graph
        className="surface"
        ariaLabel="Articles by topic"
        graph={graph}
        rendererFactory={createRenderer}
        layout={null}
        fitToViewOnLayout={fit}
        itemList={false}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
      />
      <p className="status" role="status">
        {graph.nodes.length.toLocaleString('en')} articles and{' '}
        {graph.edges!.length.toLocaleString('en')} links between them.
      </p>
    </>
  )
}
