import { createRandom } from '../load-graph.mjs'

const DEPARTMENTS = 12
const TEAMS = 120

/**
 * Services of a company: departments with teams, most links inside a team, some
 * to other teams of the department and few to the rest. Teams differ in size.
 */
export function createCompany(count, seed = 7) {
  const random = createRandom(seed)
  // The first team is about ten times as large as the last one.
  const weights = Array.from({ length: TEAMS }, (_, i) => 1 / (1 + i / 13))
  const sum = weights.reduce((a, b) => a + b)
  const starts = [0]
  for (const weight of weights)
    starts.push(starts.at(-1) + Math.max(3, Math.round((weight / sum) * count)))
  const total = starts.at(-1)
  const teamOf = []
  for (let team = 0; team < TEAMS; team++)
    for (let i = starts[team]; i < starts[team + 1]; i++) teamOf.push(team)
  const member = (team) =>
    starts[team] + Math.floor(random() * (starts[team + 1] - starts[team]))
  const nodes = teamOf.map((team, index) => ({
    id: `n${index}`,
    label: `service-${index}`,
    data: {
      department: `Department ${(team % DEPARTMENTS) + 1}`,
      team: `Team ${team + 1}`,
      status: random() < 0.02 ? 'failed' : 'ok'
    }
  }))
  const edges = Array.from({ length: total * 2 }, (_, index) => {
    const source = index % total
    const own = teamOf[source]
    const kind = random()
    const team =
      kind < 0.9
        ? own
        : kind < 0.97
          ? (own + DEPARTMENTS * (1 + Math.floor(random() * 3))) % TEAMS
          : Math.floor(random() * TEAMS)
    return {
      id: `e${index}`,
      source: `n${source}`,
      target: `n${member(team)}`,
      directed: true
    }
  })
  return { nodes, edges }
}

/** Groups from the fields `department` and `team`, as an app would write it. */
export function groupByTeam(nodes) {
  const groups = new Map()
  for (const { id, data } of nodes) {
    if (!groups.has(data.department))
      groups.set(data.department, { id: data.department })
    const team = groups.get(data.team)
    if (team) team.nodeIds.push(id)
    else
      groups.set(data.team, {
        id: data.team,
        parentId: data.department,
        nodeIds: [id]
      })
  }
  return [...groups.values()].map((group) => ({ ...group, showAmount: true }))
}
