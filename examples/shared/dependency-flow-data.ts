import type { RawGraph } from '@graphspotlight/core'
import {
  investigationGraph,
  type InvestigationNode,
  type InvestigationEdge
} from './investigation-data.js'
export type FlowNode = InvestigationNode
export type FlowEdge = InvestigationEdge
export const initialDependencyGraph: RawGraph<FlowNode, FlowEdge> = {
  nodes: investigationGraph.nodes
    .filter((node) => node.id === 'web' || node.id === 'gateway')
    .map((node) => ({
      ...node,
      position: { x: node.position!.x * 2.4, y: node.position!.y * 1.8 }
    })),
  edges: investigationGraph.edges!.filter((edge) => edge.id === 'web-gateway')
}
export const dependencyFlowTheme = {
  backgroundColor: '#f8fafc',
  node: { radius: 22, fill: '#2563eb', stroke: '#cbd5e1', strokeWidth: 1 },
  edge: { stroke: '#64748b', strokeWidth: 2 },
  label: { fontSize: 12 }
}
