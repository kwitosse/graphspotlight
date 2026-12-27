import type { GraphEngine } from './graph-engine.js'

type OpenGroups = (ids: ReadonlySet<string>) => void

const openers = new WeakMap<object, OpenGroups>()

/**
 * Whoever keeps the list of closed groups registers how to open some of them,
 * so that a control can ask for it. Returns the cleanup.
 *
 * @internal
 */
export function setGroupOpener(engine: object, open: OpenGroups): () => void {
  openers.set(engine, open)
  return () => {
    if (openers.get(engine) === open) openers.delete(engine)
  }
}

/** Asks to open the groups around a node. False when nobody can open them. */
export function openGroupsAround<N, E>(
  engine: GraphEngine<N, E>,
  nodeKey: string
): boolean {
  const open = openers.get(engine)
  const around = (engine.viewSnapshot().groups ?? []).filter(
    ({ collapsed, sourceNodeKeys }) =>
      collapsed && sourceNodeKeys.includes(nodeKey)
  )
  if (!open || around.length === 0) return false
  open(new Set(around.map(({ id }) => id)))
  return true
}
