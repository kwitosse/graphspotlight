import type { Kind, State } from './manifest'

export const kindNames: Record<Kind, string> = {
  source: 'Source',
  seed: 'Seed',
  model: 'Model',
  snapshot: 'Snapshot',
  semantic_model: 'Semantic model',
  metric: 'Metric',
  saved_query: 'Saved query',
  exposure: 'Exposure'
}

/** Color is never the only sign: every card names its state as well. */
export const stateNames: Record<State, string> = {
  failed: 'failed',
  skipped: 'skipped',
  warning: 'warning',
  passed: 'passed',
  unknown: ''
}

export const stateColors: Record<State, [light: string, dark: string]> = {
  failed: ['#dc2626', '#f87171'],
  skipped: ['#7c3aed', '#b79bff'],
  warning: ['#c27803', '#ffbd62'],
  passed: ['#16a34a', '#4ade80'],
  unknown: ['#8a94a8', '#77839a']
}

export const secondsText = (seconds: number) =>
  seconds < 0.1
    ? 'under 0.1 s'
    : seconds < 10
      ? `${seconds.toFixed(1)} s`
      : `${Math.round(seconds)} s`
