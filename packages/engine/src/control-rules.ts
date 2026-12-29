import { setControlStyleRules } from './engine-rendering.js'
import type { EngineState } from './engine-state.js'
import type { GraphStyleRules } from './style-rules.js'

type Rules = GraphStyleRules<never, never>

const rulesOf = new WeakMap<object, Map<string, Rules>>()

/**
 * Adds the style rules of one control after those of the app, next to the rules
 * of other controls. Null removes them.
 */
export function setControlRules<NodeData, EdgeData>(
  state: EngineState<NodeData, EdgeData>,
  control: string,
  rules: GraphStyleRules<NodeData, EdgeData> | null
): void {
  const all = rulesOf.get(state) ?? new Map<string, Rules>()
  rulesOf.set(state, all)
  if (rules) all.set(control, rules as unknown as Rules)
  else if (!all.delete(control)) return
  const parts = [...all.values()] as unknown as GraphStyleRules<
    NodeData,
    EdgeData
  >[]
  setControlStyleRules(
    state,
    parts.length === 0
      ? null
      : {
          nodes: parts.flatMap(({ nodes = [] }) => nodes),
          edges: parts.flatMap(({ edges = [] }) => edges)
        }
  )
}
