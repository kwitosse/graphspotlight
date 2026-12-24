import type { Connection, Health, Metrics, PeerKind } from './service-map'

export const healthText: Record<Health, string> = {
  failing: 'Failing',
  slow: 'Slow',
  healthy: 'Healthy',
  idle: 'No calls'
}
/** The same states when the map shows load. */
export const loadText = { failing: 'Over capacity', slow: 'Busy' }
export const kindText: Record<PeerKind, string> = {
  service: 'Service',
  database: 'Database',
  external: 'External'
}
/** A mark per state, so color never carries the meaning alone. */
export const healthMark: Record<Health, string> = {
  failing: '✕',
  slow: '!',
  healthy: '✓',
  idle: '–'
}

export function duration(ms: number): string {
  if (ms >= 1000) return `${(ms / 1000).toFixed(ms >= 10_000 ? 0 : 1)} s`
  return `${ms >= 10 ? Math.round(ms) : ms.toFixed(1)} ms`
}
export function percent(share: number): string {
  if (share > 0 && share < 0.001) return '<0.1%'
  return `${(share * 100).toFixed(share > 0 && share < 0.1 ? 1 : 0)}%`
}
export function rate(perMinute: number): string {
  return perMinute >= 10 ? String(Math.round(perMinute)) : perMinute.toFixed(1)
}
const clock = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'UTC'
})
export const time = (ms: number) => clock.format(ms)

/** The one line under a name on the map and in lists. */
export function summary(
  metrics: Metrics,
  connection?: Pick<Connection, 'async'>
): string {
  if (metrics.calls === 0) return 'No calls'
  const errors =
    metrics.failed > 0 ? ` · ${percent(metrics.errorRate)} errors` : ''
  return `p95 ${duration(metrics.p95)}${connection?.async ? ' delay' : ''}${errors}`
}

/** Cards have room for one value, so errors replace the latency. */
export function cardSummary(metrics: Metrics): string {
  if (metrics.calls === 0) return 'No calls'
  return metrics.failed > 0
    ? `${percent(metrics.errorRate)} errors`
    : `p95 ${duration(metrics.p95)}`
}
