import type { GraphLayoutPreviewStatus } from '@graphspotlight/engine'

export type LabAction = 'load' | 'reset' | 'preview' | 'apply' | 'discard'

export interface LabAvailabilityInput {
  /** Preview job state, or undefined when no comparison exists. */
  readonly status: GraphLayoutPreviewStatus | undefined
  /** The neighbor batch is committed to the source graph. */
  readonly loaded: boolean
  /** The neighbor request is in flight. */
  readonly loading: boolean
}

/**
 * Why a lab action is unavailable, or null when it is available.
 *
 * The disabled rules are the lab's original booleans: Apply needs a ready
 * preview, Discard needs a computing or shown preview, Load needs an unloaded
 * fixture, Reset waits for loading, Preview waits for loading, computing and
 * applying. Only the explanations are new.
 */
export function labAvailability({
  status,
  loaded,
  loading
}: LabAvailabilityInput): Record<LabAction, string | null> {
  const busyLoading = 'Available after the neighbor batch finishes loading.'
  return {
    load: loading
      ? 'The neighbor batch is loading.'
      : loaded
        ? 'Neighbors are already loaded. Reset fixture to load them again.'
        : null,
    reset: loading ? busyLoading : null,
    preview: loading
      ? busyLoading
      : status === 'computing'
        ? 'A comparison is running. Discard cancels it.'
        : status === 'applying'
          ? 'Positions are being applied.'
          : null,
    apply:
      status === 'preview'
        ? null
        : status === 'computing'
          ? 'Available when the comparison finishes.'
          : status === 'applying'
            ? 'Positions are being applied.'
            : status === 'applied'
              ? 'This arrangement is already applied. Compare again to place nodes anew.'
              : status === 'error' || status === 'stale'
                ? 'The selected mode has no arrangement to apply. Change settings or the preview mode and compare again.'
                : 'Run Compare and preview first.',
    discard:
      status === 'computing' || status === 'preview'
        ? null
        : status === 'applying'
          ? 'Positions are being applied.'
          : status === 'applied'
            ? 'The arrangement is committed. Reset fixture restores the initial positions.'
            : status === 'error' || status === 'stale'
              ? 'The comparison ended without a preview. Nothing is shown to discard.'
              : 'Nothing to discard. Compare and preview first.'
  }
}

export const labActionLabels: Record<LabAction, string> = {
  load: 'Load neighbors',
  reset: 'Reset fixture',
  preview: 'Compare and preview',
  apply: 'Apply',
  discard: 'Discard'
}
