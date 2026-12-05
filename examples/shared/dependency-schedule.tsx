import { useState } from 'react'
import { analyzeCriticalPath } from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'
import { createTeamLaneLayout } from './team-lanes.js'
import { isActive } from './temporal-window.js'

const jobs = [
  { id: 'brief', label: 'Prepare brief', team: 'Studio', days: 1 },
  { id: 'proof', label: 'Make proof', team: 'Studio', days: 3 },
  { id: 'review', label: 'Review brief', team: 'Desk', days: 1 },
  { id: 'handoff', label: 'Hand off', team: 'Desk', days: 1 }
] as const

// One slot per working day. The fixed six-day window skips the weekend.
const workdays = [7, 8, 11, 12, 13, 14].map((day) => Date.UTC(2026, 4, day))
const dayLabel = (time: number) => new Date(time).toISOString().slice(5, 10)
const reviewInputId = 'review-input'
const predecessorOptions = jobs.filter((job) => job.id !== 'review')

export function planReview(predecessor: string) {
  if (!predecessorOptions.some((job) => job.id === predecessor))
    return {
      ok: false,
      message: 'Choose a listed predecessor for Review brief.'
    } as const
  const dependencies = [
    { id: 'make-proof', source: 'brief', target: 'proof', directed: true },
    {
      id: reviewInputId,
      source: predecessor,
      target: 'review',
      directed: true
    },
    { id: 'deliver', source: 'review', target: 'handoff', directed: true }
  ]
  const graph = createGraphStore({
    nodes: jobs.map((job) => ({ id: job.id, label: job.label, data: job })),
    edges: dependencies
  }).snapshot()
  const analysis = analyzeCriticalPath(graph, {
    duration: (node) => node.data!.days
  })
  if (analysis.status === 'cyclic')
    return {
      ok: false,
      message:
        'Hand off already depends on Review brief. This change would create a cycle.'
    } as const

  const layout = createTeamLaneLayout<(typeof jobs)[number]>({
    lane: (node) => node.data!.team,
    laneOrder: ['Studio', 'Desk']
  })
  // The lane recipe supplies membership and reading order. The calendar
  // supplies horizontal positions, independently of structural DAG ranks.
  layout.run(graph, {
    geometry: {
      units: 'world',
      provenance: {
        graphVersion: graph.version,
        styleRevision: 0,
        metricsRevision: 0
      },
      nodes: graph.nodes.map(({ id, key }) => ({
        id,
        key,
        size: { width: 1, height: 1 },
        padding: { top: 0, right: 0, bottom: 0, left: 0 }
      })),
      labels: []
    }
  })
  const timings = new Map(
    analysis.timings.map((timing) => [timing.nodeId, timing])
  )
  const records = new Map(graph.nodes.map((node) => [node.key, node.data!]))
  const lanes = layout.getLaneGeometry()!.lanes.map((lane) => ({
    team: lane.label,
    rows: lane.nodeKeys.map((key) => {
      const job = records.get(key)!
      const timing = timings.get(job.id)!
      const start = workdays[timing.earliestStart]
      const lastDay = workdays[timing.earliestFinish - 1]
      const interval = { start, end: lastDay + 86_400_000 }
      return {
        ...job,
        start: dayLabel(start),
        lastDay: dayLabel(lastDay),
        critical: analysis.criticalNodeIds.includes(job.id),
        slack: timing.slack,
        occupied: workdays.map((at) =>
          isActive(interval, { mode: 'instant', at })
        )
      }
    })
  }))
  return {
    ok: true,
    predecessor,
    lanes,
    dependencies,
    duration: analysis.totalDuration,
    lastDay: dayLabel(workdays[analysis.totalDuration - 1])
  } as const
}

function initialPlan() {
  const plan = planReview('brief')
  if (!plan.ok) throw new Error(plan.message)
  return plan
}

export function DependencySchedule() {
  const [plan, setPlan] = useState(initialPlan)
  const [candidate, setCandidate] = useState(plan.predecessor)
  const [message, setMessage] = useState('')
  function apply() {
    const next = planReview(candidate)
    if (!next.ok) {
      setMessage(next.message + ' The saved schedule is unchanged.')
      return
    }
    setPlan(next)
    setMessage(
      'Saved ' +
        reviewInputId +
        ' from ' +
        next.predecessor +
        ' to review. Last workday ' +
        next.lastDay +
        '.'
    )
  }
  function reset() {
    const initial = initialPlan()
    setPlan(initial)
    setCandidate(initial.predecessor)
    setMessage('Original dependency and dates restored.')
  }
  const grid = {
    display: 'grid',
    gridTemplateColumns: 'repeat(6, minmax(0, 1fr))'
  }
  return (
    <section aria-label="Dependency schedule">
      <h1>Edit a proofing schedule</h1>
      <p>
        The desk can review the brief immediately after preparation, or wait for
        the studio proof. Change the review input and compare the handoff date.
      </p>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'end',
          gap: '0.6rem'
        }}
      >
        <label>
          Review predecessor{' '}
          <select
            value={candidate}
            onChange={(e) => setCandidate(e.currentTarget.value)}
          >
            {predecessorOptions.map((job) => (
              <option key={job.id} value={job.id}>
                {job.label}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={apply}>
          Apply dependency
        </button>
        <button type="button" onClick={reset}>
          Reset schedule
        </button>
      </div>
      <p role="status" aria-label="Edit result">
        {message}
      </p>
      <h2>May 2026 workdays</h2>
      <p>
        Each column is one full UTC weekday. Weekends are skipped. Every weekday
        is available and a successor starts on the next workday after its
        predecessor finishes.
      </p>
      <p>
        <strong>Last workday {plan.lastDay}</strong> · {plan.duration} workdays
      </p>
      {plan.lanes.map((lane) => (
        <section key={lane.team} aria-label={lane.team}>
          <h3>{lane.team}</h3>
          <div aria-hidden="true" style={{ ...grid, textAlign: 'center' }}>
            {workdays.map((day) => (
              <span key={day}>{new Date(day).getUTCDate()}</span>
            ))}
          </div>
          <ul style={{ listStyle: 'none', padding: 0 }}>
            {lane.rows.map((job) => (
              <li key={job.id} style={{ marginBottom: '0.65rem' }}>
                <strong>{job.label}</strong> <code>{job.id}</code>
                <div>
                  {job.start} to {job.lastDay} inclusive ·{' '}
                  {job.critical
                    ? 'Critical'
                    : 'Slack in workdays: ' + job.slack}
                </div>
                <div aria-hidden="true" style={{ ...grid, height: '0.7rem' }}>
                  {job.occupied.map((active, index) => (
                    <span
                      key={workdays[index]}
                      style={{
                        border: '1px solid currentColor',
                        opacity: active ? 1 : 0.25,
                        background: active ? 'currentColor' : 'transparent'
                      }}
                    />
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <h2>Dependencies</h2>
      <ul aria-label="Saved dependencies">
        {plan.dependencies.map((edge) => (
          <li key={edge.id}>
            <code>{edge.id}</code> · {edge.source} → {edge.target}
            {edge.id === reviewInputId ? ' (editable)' : ' (fixed)'}
          </li>
        ))}
      </ul>
    </section>
  )
}
