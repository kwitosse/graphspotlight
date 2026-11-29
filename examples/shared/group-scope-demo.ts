import type { GraphEngine } from '@graphspotlight/engine'
import type { GraphId } from '@graphspotlight/core'
import type { GroupScopeController, GroupScopeState } from './group-scope.js'

/**
 * Pointer and keyboard entry for the group scope recipe. Shared by the
 * Vanilla and React examples; it only translates input into controller calls.
 *
 * - Double-click a group node to enter it.
 * - In the focused graph: ArrowRight/ArrowLeft move focus between visible
 *   nodes, Enter enters a focused group, Escape or Backspace goes back.
 */
export function attachGroupScopeInput<N, E>(
  surface: HTMLElement,
  engine: GraphEngine<N, E>,
  scope: GroupScopeController<N, E>,
  announce: (message: string) => void
): () => void {
  surface.tabIndex = 0
  const labelOf = (id: GraphId | null) => {
    if (id === null) return 'nothing'
    const node = engine.viewSnapshot().nodes.find((item) => item.id === id)
    const group = scope.groupForViewNode(id)
    const name = node?.label ?? String(id)
    return group === null ? name : `group ${name} (Enter opens it)`
  }
  const enter = (groupId: string) => {
    const state = scope.enter(groupId)
    announce(state.message)
  }
  const onDoubleClick = (event: MouseEvent) => {
    const rect = surface.getBoundingClientRect()
    const hit = engine.pick({
      x: event.clientX - rect.left,
      y: event.clientY - rect.top
    })
    if (hit?.type !== 'node' || hit.provenance.kind !== 'group') return
    event.preventDefault()
    enter(hit.provenance.groupId)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.target !== surface) return
    const nodes = engine.viewSnapshot().nodes
    const focused = engine.getInteractionState().focusedNodeId
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      if (!nodes.length) return
      const index = nodes.findIndex((node) => node.id === focused)
      const step = event.key === 'ArrowRight' ? 1 : -1
      const next =
        nodes[
          index < 0
            ? step > 0
              ? 0
              : nodes.length - 1
            : (index + step + nodes.length) % nodes.length
        ]!
      engine.setInteractionState({ focusedNodeId: next.id })
      engine.render()
      announce(`Focused ${labelOf(next.id)}.`)
      event.preventDefault()
    } else if (event.key === 'Enter' && focused !== null) {
      const group = scope.groupForViewNode(focused)
      if (group === null) return
      enter(group)
      event.preventDefault()
    } else if (event.key === 'Escape' || event.key === 'Backspace') {
      if (scope.getState().depth === 0) return
      announce(scope.back().message)
      event.preventDefault()
    }
  }
  surface.addEventListener('dblclick', onDoubleClick)
  surface.addEventListener('keydown', onKeyDown)
  return () => {
    surface.removeEventListener('dblclick', onDoubleClick)
    surface.removeEventListener('keydown', onKeyDown)
  }
}

/** One-line summary of a crossing edge, keeping the original direction. */
export function describeBoundaryEdge(
  edge: GroupScopeState['boundaryEdges'][number],
  labels: ReadonlyMap<string, string>
): string {
  const name = (id: GraphId) => labels.get(String(id)) ?? String(id)
  const arrow = edge.directed ? '→' : '—'
  return `${name(edge.sourceId)} ${arrow} ${name(edge.targetId)} (${edge.direction === 'outgoing' ? 'leaves' : 'enters'} the group, edge ${String(edge.edgeId)})`
}
