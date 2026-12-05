import {
  analyzeCriticalPath,
  type CriticalPathNodeTiming,
  type CriticalPathOptions,
  type CriticalPathResult
} from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'

type Activity = { hours: number }

export function inspectProjectSchedule(reviewHours = 6) {
  const graph = createGraphStore<Activity>({
    nodes: [
      { id: 'Intake', data: { hours: 2 } },
      { id: 'Implementation', data: { hours: 4 } },
      { id: 'Security review', data: { hours: reviewHours } },
      { id: 'Publish', data: { hours: 1 } },
      { id: 'Archive notes', data: { hours: 2 } }
    ],
    edges: [
      {
        id: 'build',
        source: 'Intake',
        target: 'Implementation',
        directed: true
      },
      {
        id: 'review',
        source: 'Intake',
        target: 'Security review',
        directed: true
      },
      {
        id: 'publish-build',
        source: 'Implementation',
        target: 'Publish',
        directed: true
      },
      {
        id: 'publish-review',
        source: 'Security review',
        target: 'Publish',
        directed: true
      }
    ]
  }).snapshot()
  const options: CriticalPathOptions<Activity> = {
    duration: ({ data }) => data?.hours ?? Number.NaN
  }
  const result: CriticalPathResult = analyzeCriticalPath(graph, options)
  if (result.status === 'cyclic')
    throw new Error(
      'Activities blocked by cycles include ' + result.blockedNodeIds.join(', ')
    )
  const critical = new Set(result.criticalNodeIds)
  const criticalEdges = new Set(result.criticalEdgeIds)
  return {
    graphVersion: result.graphVersion,
    totalDuration: result.totalDuration,
    activities: result.timings.map((timing: CriticalPathNodeTiming) => ({
      activity: timing.nodeId,
      duration: timing.duration,
      earliestStart: timing.earliestStart,
      earliestFinish: timing.earliestFinish,
      latestStart: timing.latestStart,
      latestFinish: timing.latestFinish,
      slack: timing.slack,
      critical: critical.has(timing.nodeId)
    })),
    dependencies: graph.edges
      .filter(({ id }) => criticalEdges.has(id))
      .map(({ id, source, target }) => ({ id, source, target }))
  }
}
