import type { LiveEvent, LiveSnapshot } from './buffer.js'

/** Sequential oracle. Each source event is applied individually, without GraphStore or the buffer. */
export function reference(initial: LiveSnapshot['graph']) {
  type Node = LiveSnapshot['graph']['nodes'][number]
  type Edge = LiveSnapshot['graph']['edges'][number]
  const nodes = new Map(initial.nodes.map((node) => [String(node.id), node]))
  const edges = new Map(initial.edges.map((edge) => [String(edge.id), edge]))

  function apply(event: LiveEvent): void {
    if (event.type === 'station-load') {
      const key = String(event.id)
      const node = nodes.get(key)!
      nodes.set(key, { ...node, data: { ...node.data, load: event.value } })
    } else if (event.type === 'link-throughput') {
      const key = String(event.id)
      const edge = edges.get(key)!
      edges.set(key, {
        ...edge,
        data: { ...edge.data, throughput: event.value }
      })
    } else {
      const op = event.operation
      switch (op.type) {
        case 'add-node':
          nodes.set(String(op.node.id), op.node)
          break
        case 'add-edge':
          edges.set(String(op.edge.id), op.edge)
          break
        case 'remove-node':
          nodes.delete(String(op.id))
          for (const edge of edges.values())
            if (
              String(edge.source) === String(op.id) ||
              String(edge.target) === String(op.id)
            )
              edges.delete(String(edge.id))
          break
        case 'remove-edge':
          edges.delete(String(op.id))
          break
        case 'update-edge-endpoints': {
          const key = String(op.id)
          const edge = edges.get(key)!
          edges.set(key, {
            ...edge,
            source: op.source,
            target: op.target,
            directed: op.directed ?? edge.directed
          })
          break
        }
      }
    }
  }

  function graph(): { nodes: Node[]; edges: Edge[] } {
    return { nodes: [...nodes.values()], edges: [...edges.values()] }
  }

  return { apply, graph }
}
