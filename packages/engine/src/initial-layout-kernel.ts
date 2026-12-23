import { createForceLayout } from '@graphspotlight/layouts'

// Loaded on demand, so graphs that bring their own positions or layout do not
// ship the force simulation.
export const createInitialForceLayout = <NodeData, EdgeData>() =>
  createForceLayout<NodeData, EdgeData>({ spacing: 'labels' })
