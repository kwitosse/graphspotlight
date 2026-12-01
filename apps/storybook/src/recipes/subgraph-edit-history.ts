import { createGraphStore } from '@graphspotlight/core'
import {
  copySubgraph,
  createEditHistory,
  parseSubgraphClipboard,
  planPasteSubgraph,
  serializeSubgraphClipboard,
  type CopySubgraphResult,
  type EditHistoryEntry,
  type PasteSubgraphOptions,
  type SubgraphClipboard
} from '@graphspotlight/editing'

export type ClipboardAction =
  | 'duplicate'
  | 'undo'
  | 'redo'
  | 'clear history'
  | 'reject links'
  | 'reject format'

function inspectEntry(entry: EditHistoryEntry | null) {
  return (
    entry && {
      label: entry.label,
      nodes: entry.nodes.map(({ id, before, after }) => ({
        id,
        created: !before && Boolean(after)
      })),
      edges: entry.edges.map(({ id, before, after }) => ({
        id,
        created: !before && Boolean(after)
      }))
    }
  )
}

function readClipboard(clipboard: SubgraphClipboard) {
  return {
    format: clipboard.format,
    version: clipboard.version,
    internalLinks: clipboard.edges.map((edge) => edge.id),
    droppedEdgeCount: clipboard.droppedEdgeCount
  }
}

export function createClipboardExample(publish: (report: unknown) => void) {
  const store = createGraphStore({
    nodes: [
      { id: 'api', label: 'API', position: { x: -60, y: 0 } },
      { id: 'cache', label: 'Cache', position: { x: 25, y: 0 } },
      { id: 'audit', label: 'Audit', position: { x: 90, y: 0 } }
    ],
    edges: [
      { id: 'read', source: 'api', target: 'cache' },
      { id: 'record', source: 'api', target: 'audit' }
    ]
  })
  const history = createEditHistory(store, { limit: 6 })
  const selection = ['api', 'cache']
  function report(action: string, result?: unknown) {
    publish({
      action,
      result,
      history: history.getState(),
      nodes: store.getNodes().map(({ id, position }) => ({ id, position })),
      edges: store
        .getEdges()
        .map(({ id, source, target }) => ({ id, source, target }))
    })
  }
  report('ready')
  return {
    run(action: ClipboardAction) {
      if (action === 'duplicate' || action === 'reject links') {
        const copied: CopySubgraphResult<unknown, unknown> = copySubgraph(
          store,
          selection,
          {
            externalEdges: action === 'reject links' ? 'reject' : 'drop'
          }
        )
        if (!copied.ok) {
          report(action, { reason: copied.reason, message: copied.message })
          return
        }
        const payload = serializeSubgraphClipboard(copied.clipboard)
        const reopened = parseSubgraphClipboard(payload)
        if (!reopened)
          throw new Error('The SDK did not read its own clipboard.')
        const options: PasteSubgraphOptions = { offset: { x: 20, y: 60 } }
        const plan = planPasteSubgraph(store, reopened, options)
        const transaction = history.begin('Duplicate API and cache')
        store.applyBatch(plan.operations)
        const entry = transaction.end()
        report(action, {
          clipboard: readClipboard(reopened),
          transactionLabel: transaction.label,
          addedEdgeIds: Object.fromEntries(plan.edgeIds),
          entry: inspectEntry(entry)
        })
      } else if (action === 'reject format') {
        const foreign =
          '{"format":"application/vnd.example","version":2,"nodes":[],"edges":[]}'
        report(action, { accepted: parseSubgraphClipboard(foreign) !== null })
      } else if (action === 'clear history') {
        history.clear()
        report(action)
      } else {
        const result = action === 'undo' ? history.undo() : history.redo()
        report(
          action,
          result.ok
            ? { label: result.label }
            : { reason: result.reason, message: result.message }
        )
      }
    },
    destroy: () => history.dispose()
  }
}
