import {
  createGraphStore,
  createNeighborLoader,
  reconcileGraph,
  snapshotToRawGraph,
  type NeighborLoader
} from '@graphspotlight/core'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore
} from 'react'
import type { KnowledgeRow, KnowledgeSource } from './neo4j/source'
import { toGraph, type EntityData, type RelationData } from './neo4j/toGraph'

export type LoadStatus = 'loading' | 'loaded' | { error: string }

/** Holds everything loaded so far and fetches neighbors on request. */
export function useKnowledgeGraph(source: KnowledgeSource) {
  const [store] = useState(() => createGraphStore<EntityData, RelationData>())
  const [loads, setLoads] = useState<ReadonlyMap<string, LoadStatus>>(new Map())
  const [startError, setStartError] = useState<string>()
  const [startNode, setStartNode] = useState<string>()
  const [attempt, setAttempt] = useState(0)
  const loaderRef = useRef<NeighborLoader | null>(null)

  const version = useSyncExternalStore(
    useCallback((changed) => store.on('graph:changed', changed), [store]),
    () => store.getVersion()
  )
  // The version is the dependency: the store object itself never changes.
  const graph = useMemo(
    () => snapshotToRawGraph(store.snapshot()),
    [store, version]
  )

  const expand = useCallback(async (id: string) => {
    const loader = loaderRef.current
    if (!loader) return
    const setStatus = (status?: LoadStatus) =>
      setLoads((previous) => {
        const next = new Map(previous)
        if (status) next.set(id, status)
        else next.delete(id)
        return next
      })
    setStatus('loading')
    try {
      const result = await loader.load(id)
      if (loaderRef.current !== loader) return
      if (result.status === 'success') setStatus('loaded')
      else if (result.status === 'error')
        setStatus({ error: toMessage(result.error) })
      else setStatus()
    } catch (error) {
      // Thrown when too many requests are already running.
      setStatus({ error: toMessage(error) })
    }
  }, [])

  const add = useCallback(
    (row: KnowledgeRow) => {
      reconcileGraph(store, toGraph([row]), { mode: 'upsert' })
      void expand(row.node.elementId)
    },
    [store, expand]
  )

  useEffect(() => {
    const starting = new AbortController()
    const loader = createNeighborLoader({
      store,
      transport: async ({ nodeId, signal }) =>
        toGraph(await source.neighbors(String(nodeId), signal))
    })
    loaderRef.current = loader
    source.start(starting.signal).then(
      ([row]) => {
        if (starting.signal.aborted) return
        if (!row) return setStartError('The database has no nodes yet.')
        add(row)
        setStartNode(row.node.elementId)
      },
      (error) => {
        if (!starting.signal.aborted) setStartError(toMessage(error))
      }
    )
    return () => {
      starting.abort()
      loaderRef.current = null
      loader.dispose()
      store.clear()
    }
  }, [source, store, add, attempt])

  const restart = useCallback(() => {
    setLoads(new Map())
    setStartError(undefined)
    setStartNode(undefined)
    setAttempt((value) => value + 1)
  }, [])

  return { graph, loads, startError, startNode, add, expand, restart }
}

export function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
