import type { EngineState } from './engine-state.js'
import {
  GraphStyleEvaluationError,
  type ResolvedGraphStyleRules,
  type EvaluatedStyles,
  evaluateStyleRules
} from './style-rules.js'
import { withAutomaticLook } from './automatic-look.js'
import type { GraphViewSnapshot } from './view.js'

export function evaluateStyles<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  snapshot: GraphViewSnapshot<NodeData, EdgeData>,
  rules: ResolvedGraphStyleRules<NodeData, EdgeData>
): EvaluatedStyles {
  if (runtime.evaluatingStyles)
    throw new GraphStyleEvaluationError('Style evaluation is reentrant.')
  runtime.evaluatingStyles = true
  const checkCurrent = (): void => {
    if (
      runtime.destroyed ||
      runtime.engine.store.getVersion() !== snapshot.sourceVersion ||
      runtime.engine.viewSnapshot() !== snapshot
    )
      throw new GraphStyleEvaluationError(
        'Graph, view or lifecycle changed during style evaluation; callbacks must be pure.'
      )
  }
  try {
    const result = evaluateStyleRules(
      snapshot,
      rules,
      checkCurrent,
      runtime.styleEvaluation?.result instanceof GraphStyleEvaluationError
        ? undefined
        : (runtime.styleEvaluation?.result.ofRules ??
            runtime.styleEvaluation?.result)
    )
    checkCurrent()
    return withAutomaticLook(runtime, snapshot, result, rules)
  } finally {
    runtime.evaluatingStyles = false
  }
}

export function getEvaluatedStyles<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  snapshot: GraphViewSnapshot<NodeData, EdgeData>
): EvaluatedStyles {
  if (runtime.evaluatingStyles)
    throw new GraphStyleEvaluationError(
      'Style evaluation cannot read resolved styles reentrantly.'
    )
  if (
    runtime.styleEvaluation?.view === snapshot &&
    runtime.styleEvaluation.rules === runtime.styleRules
  ) {
    if (runtime.styleEvaluation.result instanceof GraphStyleEvaluationError)
      throw runtime.styleEvaluation.result
    return runtime.styleEvaluation.result
  }
  try {
    const result = evaluateStyles(runtime, snapshot, runtime.styleRules)
    runtime.styleEvaluation = {
      view: snapshot,
      rules: runtime.styleRules,
      result
    }
    return result
  } catch (cause) {
    const error =
      cause instanceof GraphStyleEvaluationError
        ? cause
        : new GraphStyleEvaluationError('Style evaluation failed.', {}, cause)
    if (!runtime.destroyed) {
      // An impure callback may already have advanced the source/view. Cache
      // against that resulting view to stop its scheduled render retry from
      // invoking the same callback and creating a mutation/render feedback loop.
      const current = runtime.viewRuntime.getState()
      runtime.styleEvaluation = {
        view: current.status === 'current' ? current.snapshot : snapshot,
        rules: runtime.styleRules,
        result: error
      }
    }
    throw error
  }
}
