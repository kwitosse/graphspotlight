import { type Graph, type GraphNode, labelOf } from '../src/graph'

const MAX_LINKS = 12

export interface DetailActions {
  select(id: string): void
  /** Missing where the host takes no messages from the view. */
  ask?: ((nodes: readonly GraphNode[]) => void) | undefined
}

/** The strip below the graph: facts and connections of what is selected. */
export function renderDetails(
  element: HTMLElement,
  graph: Graph,
  selected: readonly string[],
  { select, ask }: DetailActions
): void {
  const nodes = graph.nodes.filter(({ id }) => selected.includes(id))
  const first = nodes[0]
  element.hidden = !first
  if (!first) return element.replaceChildren()

  const head = create('div', 'details-head')
  const heading = create(
    'h2',
    '',
    nodes.length === 1 ? labelOf(first) : `${nodes.length} nodes selected`
  )
  head.append(heading)
  if (nodes.length === 1 && first.group)
    head.append(create('span', 'details-group', first.group))
  if (ask) {
    const button = create(
      'button',
      'details-ask',
      nodes.length === 1 ? 'Ask about this' : 'Ask about these'
    )
    button.addEventListener('click', () => ask(nodes))
    head.append(button)
  }
  element.replaceChildren(head)

  if (nodes.length > 1) {
    element.append(
      links(
        nodes.map((node) => ({ node })),
        select
      )
    )
    return
  }
  if (first.details) element.append(create('p', 'details-text', first.details))
  const byId = new Map(graph.nodes.map((node) => [node.id, node]))
  const connections = graph.edges.flatMap(({ source, target, label }) => {
    const out = source === first.id
    if (!out && target !== first.id) return []
    const arrow = graph.directed ? '→' : ''
    const words = (...parts: (string | undefined)[]) =>
      parts.filter(Boolean).join(' ')
    return [
      out
        ? { node: byId.get(target)!, before: words(arrow, label) }
        : { node: byId.get(source)!, after: words(label, arrow) }
    ]
  })
  if (connections.length > 0) element.append(links(connections, select))
}

function links(
  entries: readonly { node: GraphNode; before?: string; after?: string }[],
  select: (id: string) => void
): HTMLElement {
  const list = create('ul', 'details-links')
  for (const { node, before, after } of entries.slice(0, MAX_LINKS)) {
    const item = create('li')
    const button = create('button')
    if (before) button.append(create('span', '', `${before} `))
    button.append(labelOf(node))
    if (after) button.append(create('span', '', ` ${after}`))
    button.addEventListener('click', () => select(node.id))
    item.append(button)
    list.append(item)
  }
  if (entries.length > MAX_LINKS)
    list.append(create('li', '', `${entries.length - MAX_LINKS} more`))
  return list
}

export function create<K extends keyof HTMLElementTagNameMap>(
  name: K,
  className = '',
  text = ''
): HTMLElementTagNameMap[K] {
  const element = document.createElement(name)
  if (className) element.className = className
  element.textContent = text
  return element
}
