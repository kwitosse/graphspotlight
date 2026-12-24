import {
  onScopeDispose,
  shallowRef,
  toValue,
  unref,
  watch,
  type MaybeRef,
  type MaybeRefOrGetter,
  type ShallowRef
} from 'vue'
import type { GraphSnapshot } from '@graphspotlight/core'
import {
  installGraphExtension,
  type GraphEngine,
  type GraphExtension,
  type GraphExtensionHandle
} from '@graphspotlight/engine'

/** @experimental */
export interface GraphSelectorOptions<Value> {
  readonly isEqual?: (previous: Value, next: Value) => boolean
}

/**
 * Select engine source state into a shallow ref. The ref only changes when the
 * selected value changes (per `isEqual`), and the subscription follows the
 * engine reference and ends with the calling scope or the engine.
 *
 * @experimental
 */
export function useGraphSelector<N, E, Value>(
  engine: MaybeRefOrGetter<GraphEngine<N, E> | null | undefined>,
  selector: (snapshot: GraphSnapshot<N, E> | null) => Value,
  options: GraphSelectorOptions<Value> = {}
): Readonly<ShallowRef<Value>> {
  const isEqual = options.isEqual ?? Object.is
  if (typeof selector !== 'function' || typeof isEqual !== 'function')
    throw new TypeError('Graph selector and equality must be functions.')
  const selected = shallowRef(selector(null)) as ShallowRef<Value>
  let version: number | undefined
  const publish = (source: GraphEngine<N, E> | null) => {
    const snapshot = source?.snapshot() ?? null
    if (source !== null && snapshot?.version === version) return
    version = snapshot?.version
    const next = selector(snapshot)
    if (!isEqual(selected.value, next)) selected.value = next
  }
  const stop = watch(
    () => toValue(engine) ?? null,
    (source, _previous, onCleanup) => {
      version = undefined
      if (source === null) {
        publish(null)
        return
      }
      let retired = false
      const offGraph = source.on('graph:changed', () => publish(source))
      const offDestroy = source.onLifecycle('engine:destroyed', () => {
        retired = true
        offGraph()
        publish(null)
      })
      publish(source)
      onCleanup(() => {
        offGraph()
        offDestroy()
        if (!retired) version = undefined
      })
    },
    { immediate: true }
  )
  onScopeDispose(stop)
  return selected
}

/** @experimental */
export interface GraphExtensionOptions {
  readonly enabled?: MaybeRefOrGetter<boolean>
}

/**
 * Install a fresh extension from `factory` on the current engine. A new engine
 * or factory disposes the previous installation; `enabled` toggles it in place.
 *
 * @experimental
 */
export function useGraphExtension<N, E>(
  engine: MaybeRefOrGetter<GraphEngine<N, E> | null | undefined>,
  factory: MaybeRef<() => GraphExtension<N, E>>,
  options: GraphExtensionOptions = {}
): Readonly<ShallowRef<GraphExtensionHandle | null>> {
  const handle = shallowRef<GraphExtensionHandle | null>(null)
  const enabled = () => toValue(options.enabled ?? true)
  const stopInstall = watch(
    () => [toValue(engine) ?? null, unref(factory)] as const,
    ([source, create], _previous, onCleanup) => {
      if (typeof create !== 'function')
        throw new TypeError('Expected an extension factory.')
      if (source === null) return
      const installed = installGraphExtension(source, create(), {
        enabled: enabled()
      })
      handle.value = installed
      onCleanup(() => {
        if (handle.value === installed) handle.value = null
        installed.dispose()
      })
    },
    { immediate: true }
  )
  const stopToggle = watch(enabled, (on) => {
    const current = handle.value
    if (!current || current.disposed) return
    if (on) current.enable()
    else current.disable()
  })
  onScopeDispose(() => {
    stopToggle()
    stopInstall()
  })
  return handle
}
