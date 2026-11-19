import type { GraphEngine } from './index.js'

export interface GraphExtensionContext<NodeData = unknown, EdgeData = unknown> {
  readonly engine: GraphEngine<NodeData, EdgeData>
  readonly signal: AbortSignal
  /** Register each owned resource; callbacks run once, in reverse order. */
  onCleanup(cleanup: () => void): void
}
export interface GraphExtension<NodeData = unknown, EdgeData = unknown> {
  readonly id: string
  readonly category: 'behavior' | 'plugin'
  activate(
    context: GraphExtensionContext<NodeData, EdgeData>
  ): void | (() => void)
  /** Terminal instance cleanup, including when installed disabled. */
  dispose?(): void
}
export interface GraphExtensionHandle {
  readonly id: string
  readonly enabled: boolean
  readonly disposed: boolean
  enable(): void
  disable(): void
  dispose(): void
}

const engines = new WeakMap<object, Map<string, GraphExtensionHandle | null>>()
const installed = new WeakSet<object>()

/** Read the existing ownership registry without exposing IDs or retaining handles. */
export function graphExtensionCounts(
  engine: object
): Readonly<{ installed: number; enabled: number }> {
  const entries = engines.get(engine)
  let enabled = 0
  for (const handle of entries?.values() ?? []) if (handle?.enabled) enabled++
  return Object.freeze({ installed: entries?.size ?? 0, enabled })
}

/** Install one resource-owning extension. Engine destruction always disposes it. */
export function installGraphExtension<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  extension: GraphExtension<NodeData, EdgeData>,
  options: { readonly enabled?: boolean } = {}
): GraphExtensionHandle {
  engine.getViewport() // Reject destroyed engines before acquiring ownership.
  if (typeof extension.id !== 'string' || extension.id.trim().length === 0)
    throw new TypeError('Extension id must be a nonempty string.')
  if (
    !['behavior', 'plugin'].includes(extension.category) ||
    typeof extension.activate !== 'function'
  )
    throw new TypeError('Expected a behavior/plugin extension with activate().')
  if (options.enabled !== undefined && typeof options.enabled !== 'boolean')
    throw new TypeError('enabled must be boolean.')
  const id = extension.id
  const ids =
    engines.get(engine) ?? new Map<string, GraphExtensionHandle | null>()
  if (ids.has(id) || installed.has(extension))
    throw new Error(`Extension ${id} is already installed.`)
  ids.set(id, null)
  engines.set(engine, ids)
  installed.add(extension)
  const owner = { engine, extension, ids, unsubscribe: () => {} }
  const handle = createExtensionHandle(id, owner)
  ids.set(id, handle)
  try {
    owner.unsubscribe = engine.onLifecycle('engine:destroyed', () =>
      handle.dispose()
    )
    if (options.enabled !== false) handle.enable()
    return handle
  } catch (error) {
    const errors: unknown[] = [error]
    attempt(() => handle.dispose(), errors)
    throwErrors(errors)
    throw error
  }
}

function createExtensionHandle<NodeData, EdgeData>(
  id: string,
  owner: {
    engine: GraphEngine<NodeData, EdgeData>
    extension: GraphExtension<NodeData, EdgeData>
    ids: Map<string, GraphExtensionHandle | null>
    unsubscribe: () => void
  } | null
): GraphExtensionHandle {
  let scope: ResourceScope | null = null
  const handle: GraphExtensionHandle = Object.freeze({
    id,
    get enabled() {
      return scope !== null
    },
    get disposed() {
      return owner === null
    },
    enable() {
      const currentOwner = owner
      if (currentOwner === null) throw new Error(`Extension ${id} is disposed.`)
      if (scope !== null) return
      currentOwner.engine.getViewport()
      const current = new ResourceScope()
      scope = current
      try {
        const cleanup = currentOwner.extension.activate(
          Object.freeze({
            engine: currentOwner.engine,
            signal: current.signal,
            onCleanup: (callback: () => void) => current.add(callback)
          })
        )
        if (cleanup !== undefined) current.add(cleanup)
      } catch (error) {
        if (scope === current) scope = null
        const errors: unknown[] = [error]
        attempt(() => current.close(), errors)
        throwErrors(errors)
      }
    },
    disable() {
      const previous = scope
      scope = null
      previous?.close()
    },
    dispose() {
      const current = owner
      if (current === null) return
      owner = null
      const errors: unknown[] = []
      attempt(current.unsubscribe, errors)
      attempt(() => handle.disable(), errors)
      attempt(() => current.extension.dispose?.(), errors)
      current.ids.delete(id)
      installed.delete(current.extension)
      throwErrors(errors)
    }
  })
  return handle
}

class ResourceScope {
  private readonly controller = new AbortController()
  private callbacks: Array<() => void> = []
  private closed = false
  get signal(): AbortSignal {
    return this.controller.signal
  }
  add(callback: () => void): void {
    if (typeof callback !== 'function')
      throw new TypeError('Cleanup must be a function.')
    if (this.closed) callback()
    else this.callbacks.push(callback)
  }
  close(): void {
    if (this.closed) return
    this.closed = true
    const callbacks = this.callbacks
    this.callbacks = []
    const errors: unknown[] = []
    attempt(() => this.controller.abort(), errors)
    for (const callback of callbacks.reverse()) attempt(callback, errors)
    throwErrors(errors)
  }
}
function attempt(callback: () => void, errors: unknown[]): void {
  try {
    callback()
  } catch (error) {
    errors.push(error)
  }
}
function throwErrors(errors: unknown[]): void {
  if (errors.length === 1) throw errors[0]
  if (errors.length > 1)
    throw new AggregateError(errors, 'Extension cleanup failed.')
}
