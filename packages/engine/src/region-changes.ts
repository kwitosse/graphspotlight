import type { EngineState } from './engine-state.js'

export function invalidateRegion<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  reason: string
): void {
  runtime.regionGeneration++
  runtime.regionScope?.end(reason)
}

export function publishWithRegionInvalidation<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  reason: string,
  publish: () => void
): void {
  const previous = runtime.regionScope
  runtime.regionGeneration++
  const errors: unknown[] = []
  try {
    publish()
  } catch (error) {
    errors.push(error)
  }
  try {
    previous?.end(reason)
  } catch (error) {
    errors.push(error)
  }
  if (errors.length === 1) throw errors[0]
  if (errors.length > 1)
    throw new AggregateError(errors, 'Region publication cleanup failed.')
}
