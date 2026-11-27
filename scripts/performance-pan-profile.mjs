import assert from 'node:assert/strict'

export function assertComparablePanPair(baseline, candidate, profile) {
  const layoutMode = profile.layout === 'main' ? 'main-thread' : 'worker'
  const labeled = profile.labels === 'all'

  for (const [revision, sample] of [
    ['baseline', baseline],
    ['candidate', candidate]
  ]) {
    assert.equal(
      sample.layoutMode,
      layoutMode,
      `Unexpected ${revision} layout mode`
    )
    assert.equal(
      sample.displayDetail,
      profile.detail,
      `Unexpected ${revision} display detail`
    )
    assert.equal(sample.labeled, labeled, `Unexpected ${revision} label mode`)
    assert.ok(sample.workload, `Missing ${revision} interaction workload`)
  }
  assert.deepEqual(
    baseline.fixture,
    candidate.fixture,
    'Different fixtures across revisions'
  )
  assert.deepEqual(
    baseline.labelWorkload,
    candidate.labelWorkload,
    'Different label workload'
  )
  assert.deepEqual(
    baseline.workload,
    candidate.workload,
    'Different interaction workload'
  )
}
