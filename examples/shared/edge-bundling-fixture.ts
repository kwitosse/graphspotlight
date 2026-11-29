import type { RawGraph } from '@graphspotlight/core'
import {
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  GRAPHORA_STYLE_ATTRIBUTE,
  createViewport,
  freezeRenderSnapshot,
  type RenderSnapshot
} from '../../packages/renderer/dist/index.js'

/** Four deterministic clouds with directional cross-cloud connections. */
export function createBundlingFixture(
  count: number,
  density = 3
): { graph: RawGraph; snapshot: RenderSnapshot } {
  if (
    !Number.isSafeInteger(count) ||
    count < 8 ||
    count % 4 !== 0 ||
    count > 20000 ||
    !Number.isSafeInteger(density) ||
    density < 1 ||
    density > 4
  )
    throw new RangeError(
      'Fixture count must be a multiple of four in [8,20000], density in [1,4].'
    )
  const colors = ['#2563eb', '#0f766e', '#c2410c', '#9333ea']
  const nodes = Array.from({ length: count }, (_, index) => {
    const cloud = index % 4,
      local = Math.floor(index / 4),
      jitterX = ((local * 37) % 101) - 50,
      jitterY = ((local * 61) % 101) - 50
    return {
      id: `n${index}`,
      position: {
        x: (cloud % 2 === 0 ? -300 : 300) + jitterX,
        y: (cloud < 2 ? -140 : 140) + jitterY
      },
      attributes: { cloud, [GRAPHORA_STYLE_ATTRIBUTE]: { fill: colors[cloud] } }
    }
  })
  const edges = nodes.flatMap((node, index) =>
    Array.from({ length: density }, (_, branch) => {
      const cloud = index % 4,
        targetCloud = (cloud + 1 + branch) % 4,
        targetLocal =
          (Math.floor(index / 4) * 17 + branch * 31 + 7) % (count / 4)
      return {
        id: `e${index}-${branch}`,
        source: node.id,
        target: `n${targetLocal * 4 + targetCloud}`,
        directed: true,
        attributes: {}
      }
    })
  )
  const renderNodes = nodes.map((node) => ({
    ...node,
    key: node.id,
    radius: 3,
    size: { width: 6, height: 6 },
    needsLayout: false,
    style: {
      ...DEFAULT_RENDER_THEME.node,
      radius: 3,
      fill: colors[Number(node.attributes.cloud)]
    }
  }))
  const byId = new Map(renderNodes.map((node) => [node.id, node]))
  return {
    graph: { nodes, edges },
    snapshot: freezeRenderSnapshot({
      nodes: renderNodes,
      edges: edges.map((edge) => ({
        ...edge,
        key: edge.id,
        sourceId: edge.source,
        targetId: edge.target,
        sourceKey: edge.source,
        targetKey: edge.target,
        sourcePoint: byId.get(edge.source)!.position,
        targetPoint: byId.get(edge.target)!.position,
        style: DEFAULT_RENDER_THEME.edge
      })),
      labels: [],
      viewport: createViewport({ width: 1000, height: 600 }),
      theme: DEFAULT_RENDER_THEME,
      interaction: DEFAULT_INTERACTION_RENDER_STATE,
      sourceVersion: 1,
      view: { id: 'bundling-fixture', version: 1 }
    })
  }
}
