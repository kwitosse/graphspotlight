import { createForceLayout } from '@graphspotlight/layouts'

// Spacing leaves room for default node bodies and their labels.
const INITIAL_LAYOUT_OPTIONS = {
  chargeStrength: -320,
  collisionRadius: 34,
  linkDistance: 90
} as const

// Loaded on demand, so graphs that bring their own positions or layout do not
// ship the force simulation.
export const createInitialForceLayout = <NodeData, EdgeData>() =>
  createForceLayout<NodeData, EdgeData>(INITIAL_LAYOUT_OPTIONS)
