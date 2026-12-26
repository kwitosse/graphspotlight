import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import type { GraphSnapshot } from '@graphspotlight/core'
import {
  installGraphExtension,
  type GraphEngine,
  type GraphExtension,
  type GraphExtensionHandle
} from '@graphspotlight/engine'

import { isEngineDestroyed } from './view.js'

export interface GraphSelectorOptions<Value> {
  readonly isEqual?: (previous: Value, next: Value) => boolean
}

/** Select source state without subscribing the component to unrelated selected values. */
export function useGraphSelector<N, E, Value>(
  engine: GraphEngine<N, E> | null,
  selector: (snapshot: GraphSnapshot<N, E> | null) => Value,
  options: GraphSelectorOptions<Value> = {}
): Value {
  const isEqual = options.isEqual === undefined ? Object.is : options.isEqual
  if (typeof selector !== 'function' || typeof isEqual !== 'function')
    throw new TypeError('Graph selector and equality must be functions.')
  const domain = useMemo(() => {
    let retired = false
    return {
      source: () => (retired ? null : engine),
      subscribe(notify: () => void) {
        if (retired || engine === null) return () => {}
        if (isEngineDestroyed(engine)) {
          // React reads the value again after subscribing and gets null.
          retired = true
          return () => {}
        }
        const offGraph = engine.on('graph:changed', notify)
        let offDestroy = () => {}
        try {
          offDestroy = engine.onLifecycle('engine:destroyed', () => {
            retired = true
            offGraph()
            offDestroy()
            notify()
          })
        } catch (error) {
          offGraph()
          throw error
        }
        return () => {
          offGraph()
          offDestroy()
        }
      }
    }
  }, [engine])
  const readSelected = useMemo(() => {
    let initialized = false
    let version: number | undefined
    let selected: Value
    return () => {
      const source = domain.source()
      const currentVersion = source?.store.getVersion()
      if (initialized && version === currentVersion) return selected
      // The source version is live even between render and subscription.
      // Avoid allocating a new snapshot wrapper for React's repeated reads.
      const snapshot = source?.snapshot() ?? null
      const next = selector(snapshot)
      if (!initialized || !isEqual(selected, next)) selected = next
      version = snapshot?.version
      initialized = true
      return selected
    }
  }, [domain, selector, isEqual])
  return useSyncExternalStore(domain.subscribe, readSelected, readSelected)
}

export interface GraphExtensionHookOptions {
  readonly enabled?: boolean
}

/** Bind a fresh effect-owned extension to an existing engine. Stabilize factory identity to retain it. */
export function useGraphExtension<N, E>(
  engine: GraphEngine<N, E> | null,
  factory: () => GraphExtension<N, E>,
  options: GraphExtensionHookOptions = {}
): void {
  const enabled = options.enabled === undefined ? true : options.enabled
  if (typeof factory !== 'function' || typeof enabled !== 'boolean')
    throw new TypeError(
      'Expected an extension factory and boolean enabled option.'
    )
  const handle = useRef<GraphExtensionHandle | null>(null)
  useEffect(() => {
    if (engine === null || isEngineDestroyed(engine)) return
    const installed = installGraphExtension(engine, factory(), { enabled })
    handle.current = installed
    return () => {
      if (handle.current === installed) handle.current = null
      installed.dispose()
    }
  }, [engine, factory])
  useEffect(() => {
    const current = handle.current
    if (!current || current.disposed) return
    if (enabled) current.enable()
    else current.disable()
  }, [engine, factory, enabled])
}
