import type { ColorScale, GraphData, Options } from '../../python/js/src/model'
import { type Graph, labelOf } from '../src/graph'

const MAX_GROUPS = 8
const MAX_TOOLTIP = 300

/** Turns the shared graph into what the notebook widget draws. */
export function toWidget(
  graph: Graph,
  view: Pick<Options, 'height' | 'wheelZoom'>
): { data: GraphData; options: Options } {
  const nodeColor = groupScale(graph.nodes)
  // Lines without a kind need no explanation.
  const kinds = groupScale(graph.edges)
  const edgeColor = kinds && { ...kinds, other: null }
  const largestNode = largest(graph.nodes.map(({ size }) => size))
  const largestEdge = largest(graph.edges.map(({ weight }) => weight))
  const taken = new Set<string>()
  return {
    data: {
      nodes: graph.nodes.map((node) => {
        const color = nodeColor?.labels.indexOf(node.group ?? '') ?? -1
        return {
          id: node.id,
          label: labelOf(node),
          tooltip: shorten([labelOf(node), node.details].join('\n').trim()),
          color: color < 0 ? null : color,
          size: largestNode ? (node.size ?? 0) / largestNode : null
        }
      }),
      edges: graph.edges.map(({ source, target, label, group, weight }) => {
        const color = edgeColor?.labels.indexOf(group ?? '') ?? -1
        const base = JSON.stringify([source, target, label])
        let id = base
        for (let copy = 2; taken.has(id); copy++) id = `${base} ${copy}`
        taken.add(id)
        return {
          id,
          source,
          target,
          directed: graph.directed,
          color: color < 0 ? null : color,
          size: largestEdge ? (weight ?? 0) / largestEdge : null,
          ...(label ? { label } : {})
        }
      })
    },
    options: {
      layout: graph.layout,
      direction: graph.direction,
      theme: 'auto',
      nodeColor,
      edgeColor,
      hasSizes: largestNode > 0,
      // The usual look of processes and org charts. Large ones stay readable
      // as circles for longer.
      boxes: graph.nodes.length <= 150,
      highlightNeighbors: true,
      toolbar: true,
      title: graph.title,
      ...view
    }
  }
}

const largest = (values: readonly (number | undefined)[]) =>
  values.reduce<number>((most, value) => Math.max(most, value ?? 0), 0)

const shorten = (text: string) =>
  text.length > MAX_TOOLTIP ? `${text.slice(0, MAX_TOOLTIP - 1)}…` : text

/**
 * Colors go to groups in the order of their first use. New groups come last,
 * so an update does not repaint the others.
 */
function groupScale(
  items: readonly { group?: string }[]
): Extract<ColorScale, { kind: 'categories' }> | null {
  const groups = [
    ...new Set(items.flatMap(({ group }) => (group ? [group] : [])))
  ]
  if (groups.length === 0) return null
  const rest = groups.length - MAX_GROUPS
  return {
    kind: 'categories',
    title: '',
    labels: groups.slice(0, MAX_GROUPS),
    other:
      rest > 0
        ? `${rest} more`
        : items.some(({ group }) => !group)
          ? 'Other'
          : null
  }
}
