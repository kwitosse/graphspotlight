import type { Point } from '@graphspotlight/core'
import type {
  GraphNodeDragGroupMember,
  GraphNodeDragGroupOptions,
  GraphNodeDragGroupSession,
  GraphNodeDragGroupStart,
  GraphNodeDragGroupState,
  RenderSnapshot
} from '@graphspotlight/renderer'

interface Host {
  snapshot(): RenderSnapshot
  sourceVersion(): number
  sourceKey(key: string, index: number): boolean
  canDrag(id: string | number): boolean
  selection(): readonly (string | number)[]
  valid(): boolean
  acquire(session: GraphNodeDragGroupSession): boolean
  release(session: GraphNodeDragGroupSession): void
  freeze(anchorId: string | number): void
  publish(members: readonly GraphNodeDragGroupMember[]): boolean
}
// Terminal public sessions retain their final state without retaining the engine.
const retiredHost: Host = {
  snapshot() {
    throw new Error('Drag group session has ended.')
  },
  sourceVersion: () => 0,
  sourceKey: () => false,
  canDrag: () => false,
  selection: () => [],
  valid: () => false,
  acquire: () => false,
  release() {},
  freeze() {},
  publish: () => false
}
export function dragGroupLimits(options: GraphNodeDragGroupOptions) {
  const limit = (
    key: 'maxDragNodes' | 'maxDragSelectionIds' | 'maxDragViewNodes',
    fallback: number,
    maximum: number
  ) => {
    const value = options[key] ?? fallback
    if (!Number.isSafeInteger(value) || value < 1 || value > maximum)
      throw new RangeError(`Invalid ${key}.`)
    return value
  }
  return {
    nodes: limit('maxDragNodes', 256, 2048),
    selection: limit('maxDragSelectionIds', 4096, 16384),
    view: limit('maxDragViewNodes', 20000, 100000)
  }
}
export function createNodeDragGroup(
  host: Host,
  options: GraphNodeDragGroupOptions
): GraphNodeDragGroupStart {
  const limits = dragGroupLimits(options)
  if (
    !Array.isArray(options.selectedNodeIds) ||
    options.selectedNodeIds.length > limits.selection
  )
    return { ok: false, reason: 'selection-budget' }
  const selected = new Set<string>()
  for (const id of options.selectedNodeIds) {
    if (
      typeof id !== 'string' &&
      (typeof id !== 'number' || !Number.isFinite(id))
    )
      throw new TypeError('Invalid drag group ID.')
    selected.add(String(id))
  }
  if (
    typeof options.anchorId !== 'string' &&
    (typeof options.anchorId !== 'number' || !Number.isFinite(options.anchorId))
  )
    throw new TypeError('Invalid drag anchor ID.')
  const anchor = String(options.anchorId)
  if (!selected.has(anchor)) return { ok: false, reason: 'anchor-unselected' }
  const selectionMatches = () => {
    const ids = host.selection()
    if (ids.length > limits.selection) return false
    const actual = [...new Set(ids.map(String))]
    return (
      actual.length === selected.size && actual.every((id) => selected.has(id))
    )
  }
  if (!selectionMatches()) return { ok: false, reason: 'selection-changed' }
  let skipped: Record<string, number> = {}
  let capturedIndices = new Map<string, number>()
  const capture = (): GraphNodeDragGroupMember[] | string => {
    const snapshot = host.snapshot()
    if (snapshot.nodes.length > limits.view) return 'view-budget'
    skipped = {}
    capturedIndices = new Map()
    const result: GraphNodeDragGroupMember[] = [],
      found = new Set<string>()
    for (const [index, node] of snapshot.nodes.entries()) {
      if (!selected.has(node.key)) continue
      found.add(node.key)
      const reason = !host.sourceKey(node.key, index)
        ? 'synthetic-or-missing'
        : !node.style.visible
          ? 'hidden'
          : !host.canDrag(node.id)
            ? 'fixed'
            : !finite(node.position)
              ? 'position'
              : null
      if (reason) {
        skipped[reason] = (skipped[reason] ?? 0) + 1
        continue
      }
      if (result.length >= limits.nodes) return 'member-budget'
      const position = Object.freeze({ ...node.position })
      result.push(
        Object.freeze({
          id: node.id,
          key: node.key,
          initialPosition: position,
          position
        })
      )
      capturedIndices.set(node.key, index)
    }
    skipped['filtered-or-missing'] = selected.size - found.size
    return result.some((node) => node.key === anchor)
      ? result
      : 'anchor-ineligible'
  }
  const preflight = capture()
  if (typeof preflight === 'string') return { ok: false, reason: preflight }
  if (!host.valid()) return { ok: false, reason: 'owner-changed' }
  host.freeze(options.anchorId)
  if (!host.valid() || !selectionMatches())
    return { ok: false, reason: 'owner-changed' }
  const members = capture()
  if (typeof members === 'string') return { ok: false, reason: members }
  let expected = host.sourceVersion(),
    active = true,
    publishing = false,
    moving = false
  const listeners = new Set<(state: GraphNodeDragGroupState) => void>()
  const deferredEnd: (() => void)[] = []
  let state: GraphNodeDragGroupState = Object.freeze({
    members: Object.freeze(members),
    delta: Object.freeze({ x: 0, y: 0 }),
    skipped: Object.freeze(skipped)
  })
  const valid = () => {
    if (
      !active ||
      !host.valid() ||
      host.sourceVersion() !== expected ||
      !selectionMatches()
    )
      return false
    const snapshot = host.snapshot()
    if (snapshot.nodes.length > limits.view) return false
    for (const member of members) {
      const index = capturedIndices.get(member.key)!,
        node = snapshot.nodes[index]
      if (
        node?.key !== member.key ||
        !node.style.visible ||
        !finite(node.position) ||
        !host.sourceKey(member.key, index) ||
        !host.canDrag(member.id)
      )
        return false
    }
    return (
      active &&
      host.valid() &&
      host.sourceVersion() === expected &&
      selectionMatches()
    )
  }
  const end = (reason = 'completed') => {
    if (!active) return
    active = false
    state = Object.freeze({ ...state, reason })
    const errors: unknown[] = []
    try {
      host.release(session)
    } catch (error) {
      errors.push(error)
    }
    const pending = [...listeners]
    listeners.clear()
    const notify = () => {
      // Publication may end reentrantly; keep its host until its version has
      // been observed, then sever ownership before invoking user callbacks.
      host = retiredHost
      capturedIndices.clear()
      selected.clear()
      for (const listener of pending)
        try {
          listener(state)
        } catch (error) {
          errors.push(error)
        }
      if (errors.length)
        throw new AggregateError(errors, 'Drag group terminal cleanup failed.')
    }
    if (publishing) deferredEnd.push(notify)
    else notify()
  }
  const session: GraphNodeDragGroupSession = Object.freeze({
    getState: () => state,
    isCurrent: () => {
      if (!publishing && !valid()) end('owner-changed')
      return active && host.valid()
    },
    end,
    onEnd(listener: (state: GraphNodeDragGroupState) => void) {
      if (
        typeof listener !== 'function' ||
        listeners.size + deferredEnd.length >= 32
      )
        throw new TypeError(
          'Invalid drag group terminal listener or listener budget exceeded.'
        )
      if (!active) {
        if (publishing) deferredEnd.push(() => listener(state))
        else listener(state)
        return () => {}
      }
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    move(delta: Readonly<Point>) {
      if (moving)
        return { accepted: false, published: false, current: active, state }
      if (!valid()) {
        end('owner-changed')
        return { accepted: false, published: false, current: false, state }
      }
      const targets = members.map((node) =>
        Object.freeze({
          ...node,
          position: Object.freeze({
            x: node.initialPosition.x + delta.x,
            y: node.initialPosition.y + delta.y
          })
        })
      )
      if (!finite(delta) || targets.some((node) => !finite(node.position))) {
        end('invalid-position')
        return { accepted: false, published: false, current: false, state }
      }
      if (state.delta.x === delta.x && state.delta.y === delta.y)
        return { accepted: true, published: false, current: true, state }
      moving = true
      const before = host.sourceVersion()
      // Source-mode observers see exactly the expected next batch version. Simulation previews retain the current version.
      expected = before + 1
      publishing = true
      let error: unknown,
        failed = false,
        didPublish = false
      try {
        didPublish = host.publish(targets)
      } catch (cause) {
        error = cause
        failed = true
      }
      publishing = false
      const after = host.sourceVersion(),
        published = after > before || didPublish
      expected = after === before ? before : before + 1
      if (published)
        state = Object.freeze({
          ...state,
          members: Object.freeze(targets),
          delta: Object.freeze({ ...delta })
        })
      moving = false
      if (failed || !valid())
        try {
          end(failed ? 'publication-error' : 'owner-changed')
        } catch (cause) {
          if (!failed) {
            error = cause
            failed = true
          }
        }
      for (const notify of deferredEnd.splice(0))
        try {
          notify()
        } catch (cause) {
          if (!failed) {
            error = cause
            failed = true
          }
        }
      return {
        accepted: !failed,
        published,
        current: active,
        state,
        ...(failed ? { error } : {})
      }
    }
  })
  if (!host.acquire(session)) {
    active = false
    host = retiredHost
    return { ok: false, reason: 'owner-changed' }
  }
  return { ok: true, session }
}
function finite(point: Readonly<Point>) {
  return Number.isFinite(point.x) && Number.isFinite(point.y)
}
