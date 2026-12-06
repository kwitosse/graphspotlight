import { describe, expect, it } from 'vitest'
import {
  arrangeTeamView,
  initialTeamRoot,
  teamReportingGraph
} from '../apps/storybook/src/recipes/team-reroot'

describe('the four-team viewing-root recipe', () => {
  it('changes the actual layout levels and preserves source reporting links', () => {
    const original = structuredClone(teamReportingGraph)
    const first = arrangeTeamView(initialTeamRoot)
    const runtime = arrangeTeamView('runtime')
    const platform = arrangeTeamView('platform')
    expect(Object.fromEntries(first.depth)).toEqual({
      operations: 0,
      platform: 1,
      runtime: 2,
      services: 1
    })
    expect(Object.fromEntries(runtime.depth)).toEqual({
      operations: 2,
      platform: 1,
      runtime: 0,
      services: 3
    })
    expect(Object.fromEntries(platform.depth)).toEqual({
      operations: 1,
      platform: 0,
      runtime: 1,
      services: 2
    })
    const y = (view: typeof first, key: string) =>
      view.positions.find(({ id }) => id === key)!.position.y
    expect(y(first, 'platform')).toBeLessThan(y(first, 'runtime'))
    expect(y(runtime, 'platform')).toBeGreaterThan(y(runtime, 'runtime'))
    expect(teamReportingGraph).toEqual(original)
    expect(
      teamReportingGraph.edges.map(({ id, source, target, directed }) => [
        id,
        source,
        target,
        directed
      ])
    ).toEqual([
      ['operations-platform', 'operations', 'platform', true],
      ['operations-services', 'operations', 'services', true],
      ['platform-runtime', 'platform', 'runtime', true]
    ])
    expect(arrangeTeamView(initialTeamRoot).positions).toEqual(first.positions)
  })
})
