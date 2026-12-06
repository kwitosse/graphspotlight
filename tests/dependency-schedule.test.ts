import { describe, expect, it } from 'vitest'
import { planReview } from '../examples/shared/dependency-schedule'

function saved(predecessor: string) {
  const result = planReview(predecessor)
  if (!result.ok) throw new Error(result.message)
  return result
}

describe('editable proofing schedule', () => {
  it('uses a fixed six-slot weekday window and reports the earliest dates and slack', () => {
    const original = saved('brief')
    expect(original.lanes.map((lane) => lane.team)).toEqual(['Studio', 'Desk'])
    const rows = original.lanes.flatMap((lane) => lane.rows)
    expect(
      rows.map((job) => [
        job.id,
        job.start,
        job.lastDay,
        job.slack,
        job.critical
      ])
    ).toEqual([
      ['brief', '05-07', '05-07', 0, true],
      ['proof', '05-08', '05-12', 0, true],
      ['review', '05-08', '05-08', 1, false],
      ['handoff', '05-11', '05-11', 1, false]
    ])
    expect(rows[1].occupied).toEqual([false, true, true, true, false, false])
    expect([original.duration, original.lastDay]).toEqual([4, '05-12'])
  })

  it('changes exactly one source, keeping job and edge IDs and recomputing the dependent jobs', () => {
    const original = saved('brief')
    const later = saved('proof')
    expect(later.dependencies).toEqual(
      original.dependencies.map((edge) =>
        edge.id === 'review-input' ? { ...edge, source: 'proof' } : edge
      )
    )
    expect(later.lanes[0].rows).toEqual(original.lanes[0].rows)
    expect(
      later.lanes[1].rows.map((job) => [
        job.id,
        job.start,
        job.slack,
        job.critical
      ])
    ).toEqual([
      ['review', '05-13', 0, true],
      ['handoff', '05-14', 0, true]
    ])
    expect([later.duration, later.lastDay]).toEqual([6, '05-14'])
    expect(saved('brief')).toEqual(original)
  })

  it('rejects a real cycle and out-of-profile predecessors before producing a schedule', () => {
    expect(planReview('handoff')).toEqual({
      ok: false,
      message: expect.stringContaining('cycle')
    })
    for (const invalid of ['review', 'other', ''])
      expect(planReview(invalid)).toEqual({
        ok: false,
        message: expect.stringContaining('listed predecessor')
      })
  })
})
