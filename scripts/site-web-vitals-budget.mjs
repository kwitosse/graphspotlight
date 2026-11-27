// WEB-17 #168: pure helpers for the site web-vitals lab driver. Kept free of
// browser and file-system access so tests can cover the arithmetic directly.

/** Nearest-rank percentile of finite numbers; null for an empty list. */
export function percentile(values, fraction) {
  const sorted = values
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b)
  if (!sorted.length) return null
  const rank = Math.ceil(fraction * sorted.length)
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1]
}

/**
 * Cumulative Layout Shift as Chromium and web-vitals define it: the largest
 * session window of shifts without recent input, where a window closes after
 * a 1 s gap or once it spans 5 s.
 */
export function cumulativeLayoutShift(shifts) {
  let worst = 0
  let current = 0
  let first = -Infinity
  let last = -Infinity
  for (const shift of [...shifts].sort((a, b) => a.startTime - b.startTime)) {
    if (shift.hadRecentInput) continue
    if (shift.startTime - last > 1000 || shift.startTime - first > 5000) {
      current = 0
      first = shift.startTime
    }
    current += shift.value
    last = shift.startTime
    worst = Math.max(worst, current)
  }
  return Number(worst.toFixed(4))
}

/**
 * Interaction to Next Paint from Event Timing entries. Entries sharing an
 * interactionId form one interaction whose latency is its longest entry. With
 * fewer than 50 interactions INP is the worst one; above that, one outlier per
 * 50 interactions is ignored. Interactions faster than the observer threshold
 * produce no entries, so `interactions` comes from the page's own count.
 */
export function interactionToNextPaint(events, interactions) {
  const latencies = new Map()
  for (const event of events) {
    if (!event.interactionId) continue
    latencies.set(
      event.interactionId,
      Math.max(latencies.get(event.interactionId) ?? 0, event.duration)
    )
  }
  const sorted = [...latencies.values()].sort((a, b) => b - a)
  const skip = Math.min(
    sorted.length - 1,
    Math.floor(Math.max(interactions, sorted.length) / 50)
  )
  return {
    inpMs: sorted.length ? sorted[Math.max(0, skip)] : 0,
    observedInteractions: sorted.length,
    interactions: Math.max(interactions, sorted.length)
  }
}

/** Sum of task time beyond 50 ms per long task, like Total Blocking Time. */
export function blockingTime(longTasks, from = 0, to = Infinity) {
  let total = 0
  for (const task of longTasks) {
    if (task.startTime < from || task.startTime > to) continue
    total += Math.max(0, task.duration - 50)
  }
  return Math.round(total)
}

const metricLimits = [
  ['lcpMs', 'LCP'],
  ['cls', 'CLS'],
  ['inpMs', 'INP'],
  ['transferBytes', 'transfer']
]

/**
 * Compares p75 lab values per profile and route against the budget file.
 * Limits merge from the profile default, the shared route entry and the
 * profile's route entry, later ones winning.
 * Returns a list of human-readable violations; an empty list passes.
 */
export function checkBudgets(results, budgets) {
  const violations = []
  for (const [profileName, profile] of Object.entries(results.profiles)) {
    const profileBudget = budgets.profiles?.[profileName]
    if (!profileBudget) {
      violations.push(`${profileName}: no budget defined`)
      continue
    }
    for (const [routeName, route] of Object.entries(profile.routes)) {
      if (route.errors?.length) {
        violations.push(
          `${profileName}/${routeName}: ${route.errors.length} sample error(s)`
        )
        continue
      }
      const limits = {
        ...profileBudget.default,
        ...budgets.routes?.[routeName],
        ...profileBudget.routes?.[routeName]
      }
      for (const [key, label] of metricLimits) {
        const limit = limits[key]
        const value = route.p75?.[key]
        if (limit === undefined) continue
        if (value === null || value === undefined)
          violations.push(`${profileName}/${routeName}: ${label} missing`)
        else if (value > limit)
          violations.push(
            `${profileName}/${routeName}: ${label} p75 ${value} > ${limit}`
          )
      }
    }
  }
  if (results.navigation) {
    const growth = results.navigation.growth
    for (const [key, limit] of Object.entries(budgets.navigation ?? {})) {
      const value = growth?.[key]
      if (value === undefined) violations.push(`navigation: ${key} missing`)
      else if (value > limit)
        violations.push(`navigation: ${key} grew by ${value} > ${limit}`)
    }
  }
  return violations
}

/**
 * Growth between the first and the last return to the starting page. Each
 * snapshot holds counters taken after a forced garbage collection.
 */
export function navigationGrowth(snapshots) {
  if (snapshots.length < 2) return null
  const first = snapshots[0]
  const last = snapshots.at(-1)
  return Object.fromEntries(
    Object.keys(first)
      .filter((key) => typeof first[key] === 'number')
      .map((key) => [key, last[key] - first[key]])
  )
}
