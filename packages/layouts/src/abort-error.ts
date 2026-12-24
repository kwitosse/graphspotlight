/**
 * Why a layout run ended without a result.
 *
 * - `cancelled`: `cancel()` was called or the abort signal fired.
 * - `superseded`: a newer run or other position work replaced it.
 * - `graph-changed`, `view-changed`, `geometry-changed`: its input is no longer
 *   current.
 * - `destroyed`: the engine or layout that owned it was destroyed.
 */
export type LayoutAbortReason =
  | 'cancelled'
  | 'superseded'
  | 'graph-changed'
  | 'view-changed'
  | 'geometry-changed'
  | 'destroyed'

/** The error of a layout run that was stopped on purpose, not one that failed. */
export interface LayoutAbortError extends Error {
  readonly name: 'AbortError'
  readonly reason: LayoutAbortReason
}

/** Creates the error that a custom layout throws when its run was stopped. */
export function createLayoutAbortError(
  message: string,
  reason: LayoutAbortReason,
  options?: ErrorOptions
): LayoutAbortError {
  return Object.assign(new Error(message, options), {
    name: 'AbortError' as const,
    reason
  })
}

/**
 * Whether a layout run was cancelled or replaced, so there is nothing to report
 * to the user. Other abort errors, for example from `fetch`, do not match.
 */
export function isLayoutAbortError(error: unknown): error is LayoutAbortError {
  return (
    error instanceof Error &&
    error.name === 'AbortError' &&
    typeof (error as Partial<LayoutAbortError>).reason === 'string'
  )
}
