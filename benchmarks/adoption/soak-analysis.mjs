/**
 * Pure verdict for soak.mjs. Only resource counts and retained heap decide;
 * timings never do, because they depend on the machine.
 */
export const MIN_SAMPLES = 6

const COUNTERS = ['domNodes', 'jsEventListeners', 'workers']

/** Median of all pairwise slopes; a few noisy GC samples cannot move it. */
export function medianSlope(points) {
  const slopes = []
  for (let left = 0; left < points.length; left++)
    for (let right = left + 1; right < points.length; right++)
      slopes.push(
        (points[right].y - points[left].y) / (points[right].x - points[left].x)
      )
  slopes.sort((a, b) => a - b)
  const middle = slopes.length / 2
  return slopes.length % 2 === 1
    ? slopes[Math.floor(middle)]
    : (slopes[middle - 1] + slopes[middle]) / 2
}

/**
 * @param samples one post-GC record per cycle, in cycle order
 * @param end the record taken after the final dispose
 */
export function evaluateSoak({
  baseline,
  samples,
  end,
  mode,
  warmup,
  maxHeapBytesPerCycle
}) {
  const problems = []
  const settled = samples.filter((sample) => sample.cycle > warmup)
  if (settled.length < MIN_SAMPLES)
    return {
      passed: false,
      problems: [
        `${settled.length} settled cycles; at least ${MIN_SAMPLES} are needed.`
      ]
    }

  // Counts must not exceed the first settled cycle at any later cycle.
  const reference = settled[0]
  for (const counter of COUNTERS) {
    const worst = settled.reduce((a, b) => (b[counter] > a[counter] ? b : a))
    if (worst[counter] > reference[counter])
      problems.push(
        `${counter} grew from ${reference[counter]} to ${worst[counter]} by cycle ${worst.cycle}.`
      )
  }
  if (mode === 'lifecycle') {
    const open = settled.find(
      (sample) => sample.workers > 0 || sample.hostChildren > 0
    )
    if (open)
      problems.push(
        `Cycle ${open.cycle} left ${open.workers} Workers and ${open.hostChildren} host children.`
      )
  }
  if (end.workers > 0) problems.push(`${end.workers} Workers after dispose.`)
  if (end.hostChildren > 0)
    problems.push(`${end.hostChildren} host children after dispose.`)
  if (end.jsEventListeners > baseline.jsEventListeners)
    problems.push(
      `${end.jsEventListeners} listeners after dispose, ${baseline.jsEventListeners} before mount.`
    )

  const heapBytesPerCycle = Math.round(
    medianSlope(
      settled.map((sample) => ({ x: sample.cycle, y: sample.heapBytes }))
    )
  )
  if (heapBytesPerCycle > maxHeapBytesPerCycle)
    problems.push(
      `Retained heap grew by ${heapBytesPerCycle} bytes per cycle; limit ${maxHeapBytesPerCycle}.`
    )
  return { passed: problems.length === 0, problems, heapBytesPerCycle }
}
