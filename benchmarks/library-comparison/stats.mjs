export const median = (values) => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b)
  if (sorted.length === 0) return undefined
  const middle = sorted.length >> 1
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2
}

export const range = (values) => {
  const finite = values.filter(Number.isFinite)
  return finite.length === 0
    ? undefined
    : { min: Math.min(...finite), max: Math.max(...finite) }
}

/** Counts frames Chrome presented or dropped, from its own trace. */
export function countPresentedFrames(events) {
  const begins = new Map()
  let presented = 0
  let partial = 0
  let dropped = 0
  for (const event of events) {
    if (event.name !== 'PipelineReporter') continue
    const key = `${event.pid}:${event.id2?.local ?? event.id}`
    if (event.ph === 'b')
      begins.set(
        key,
        event.args?.chrome_frame_reporter ?? event.args?.frame_reporter
      )
    if (event.ph !== 'e' || !begins.has(key)) continue
    const state = begins.get(key)?.state
    begins.delete(key)
    if (state === 'STATE_PRESENTED_ALL') presented++
    else if (state === 'STATE_PRESENTED_PARTIAL') partial++
    else if (state === 'STATE_DROPPED') dropped++
  }
  return { presented, partial, dropped }
}
