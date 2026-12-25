import type {
  GraphEngine,
  GraphItemControlOptions
} from '@graphspotlight/engine'
import { graphHosts } from './host.js'

/** What the graph around a control does with its reports. */
export function reportsOf(engine: GraphEngine): GraphItemControlOptions & {
  onError(error: unknown): void
} {
  return {
    onViewportChange: (viewport) =>
      graphHosts.get(engine)?.onViewportChange(viewport),
    onSelectionChange: (selection) =>
      graphHosts.get(engine)?.onSelectionChange(selection),
    onError: (error) => graphHosts.get(engine)?.onError(error)
  }
}
