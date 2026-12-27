import { performance } from 'node:perf_hooks'

export function summarize(samples) {
  const sorted = [...samples].sort((a, b) => a - b)
  const middle = sorted.length >> 1
  return {
    median:
      sorted.length % 2 === 1
        ? sorted[middle]
        : (sorted[middle - 1] + sorted[middle]) / 2,
    p95: sorted[
      Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)
    ],
    min: sorted[0],
    runs: sorted.length,
    samples
  }
}

/**
 * Runs `work` until there are `runs` samples or the time is up, after a warm-up.
 * `prepare` is not timed. At least one run always happens.
 */
export async function measure(
  work,
  { prepare = () => undefined, runs = 10, warmup = 2, budgetMs = 20_000 } = {}
) {
  const samples = []
  const startedAt = performance.now()
  let result
  for (let run = -warmup; run < runs; run++) {
    const spent = performance.now() - startedAt
    if (samples.length > 0 && spent > budgetMs) break
    const input = await prepare()
    const before = performance.now()
    result = await work(input)
    const elapsed = performance.now() - before
    // A slow first run counts, because there is no time for a warm-up.
    if (run >= 0 || elapsed > budgetMs / 3) samples.push(elapsed)
  }
  return { result, timing: summarize(samples) }
}
