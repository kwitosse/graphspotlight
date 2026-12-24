export interface PlainNode {
  id: string
  x: number
  y: number
  radius: number
  color: string
}
export interface PlainEdge {
  id: string
  source: string
  target: string
  color: string
  width: number
}
/** Library-neutral input. Every adapter converts this inside the timed section. */
export interface PlainGraph {
  nodes: PlainNode[]
  edges: PlainEdge[]
}

const COLORS = [
  '#0f766e',
  '#2563eb',
  '#7c3aed',
  '#c2410c',
  '#be123c',
  '#4d7c0f'
]
const OFFSETS = [1, 17, 43, 101, 211, 401]

/**
 * Six clusters on a ring, three edges per node, fixed positions. No layout
 * runs in any library, and nothing has a label.
 */
export function createGraph(nodeCount: number, density: number): PlainGraph {
  let state = 20260910
  const random = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 0x1_0000_0000
  }
  const ring = Math.sqrt(nodeCount) * 9
  const spread = Math.sqrt(nodeCount / COLORS.length) * 8
  const id = (index: number): string => `node-${index}`
  const nodes = Array.from({ length: nodeCount }, (_, index): PlainNode => {
    const cluster = index % COLORS.length
    const angle = (2 * Math.PI * cluster) / COLORS.length
    const radius = Math.sqrt(random()) * spread
    const theta = random() * 2 * Math.PI
    return {
      id: id(index),
      x: round(Math.cos(angle) * ring + Math.cos(theta) * radius),
      y: round(Math.sin(angle) * ring + Math.sin(theta) * radius),
      radius: index % 29 === 0 ? 7 : 4,
      color: COLORS[cluster]
    }
  })
  const edges: PlainEdge[] = []
  const edgeCount = Math.round(nodeCount * density)
  const seen = new Set<string>()
  for (const offset of OFFSETS)
    for (let source = 0; source < nodeCount; source++) {
      if (edges.length >= edgeCount) break
      const target = (source + offset) % nodeCount
      const key = `${Math.min(source, target)}-${Math.max(source, target)}`
      if (source === target || seen.has(key)) continue
      seen.add(key)
      edges.push({
        id: `edge-${edges.length}`,
        source: id(source),
        target: id(target),
        color: 'rgba(100, 116, 139, 0.5)',
        width: 0.8
      })
    }
  return { nodes, edges }
}

const round = (value: number): number => Math.round(value * 100) / 100
