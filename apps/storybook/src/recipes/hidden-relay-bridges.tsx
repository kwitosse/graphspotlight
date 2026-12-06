import { useEffect, useRef, useState } from 'react'
import { createGraphStore, type GraphId } from '@graphspotlight/core'
import {
  createGraphEngine,
  type GraphViewProjection
} from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

const relayIds = [7, 8] as const
const projection = {
  id: 'print-transfers',
  terminalNodeIds: ['desk', 'print', 'bind', 'shelf'],
  viaNodeIds: relayIds,
  // Explicitly permitted directed transfers. The undirected shelf link and
  // the direct desk-to-print link remain original records.
  edgeIds: [
    10,
    'backup',
    'east-in',
    'west-print',
    'east-print',
    'west-bind',
    'west-east',
    'east-west'
  ],
  maxHops: 3,
  maxFanout: 8,
  maxVisits: 64,
  maxOutputEdges: 4,
  maxWitnessItems: 24
} satisfies GraphViewProjection

export function createRelayBridgeInspector(surface?: HTMLElement) {
  const store = createGraphStore({
    nodes: [
      { id: 'desk', label: 'Intake', position: { x: -150, y: 0 } },
      { id: 7, label: 'West relay', position: { x: -20, y: -65 } },
      { id: 8, label: 'East relay', position: { x: -20, y: 65 } },
      { id: 'print', label: 'Print', position: { x: 130, y: -65 } },
      { id: 'bind', label: 'Bind', position: { x: 90, y: 55 } },
      { id: 'shelf', label: 'Shelf', position: { x: 175, y: 110 } }
    ],
    edges: [
      { id: 10, source: 'desk', target: 7 },
      { id: 'backup', source: 'desk', target: 7 },
      { id: 'east-in', source: 'desk', target: 8 },
      { id: 'west-print', source: 7, target: 'print' },
      { id: 'east-print', source: 8, target: 'print' },
      { id: 'west-bind', source: 7, target: 'bind' },
      { id: 'west-east', source: 7, target: 8 },
      { id: 'east-west', source: 8, target: 7 },
      { id: 'direct-proof', source: 'desk', target: 'print' },
      { id: 'shelf-link', source: 'bind', target: 'shelf', directed: false }
    ]
  })
  const engine = createGraphEngine({
    store,
    ...(surface && {
      renderer: new CanvasGraphRenderer({ labels: { mode: 'all' } })
    }),
    styleRules: {
      edges: [
        {
          id: 'directed-original',
          when: (edge) => edge.directed,
          appearance: { edge: { arrow: { end: true } } }
        },
        {
          id: 'indirect-transfer',
          when: (edge) => edge.attributes.graphoraProjection === projection.id,
          appearance: {
            edge: {
              shape: 'curve',
              stroke: '#92520b',
              strokeWidth: 3,
              strokeDash: [7, 4],
              arrow: { end: true }
            }
          }
        }
      ]
    }
  })
  if (surface) {
    engine.mount(surface)
    engine.fitToView({ padding: 26, extent: 'rendered' })
  }
  let hidden: readonly GraphId[] = []
  let limited = false

  function read() {
    const view = engine.viewSnapshot()
    const visibleEdges = new Map(view.edges.map((edge) => [edge.key, edge]))
    const bridges = view.provenance.edges.flatMap((proof) => {
      if (proof.kind !== 'projection') return []
      const { id, source, target } = visibleEdges.get(proof.visibleKey)!
      const nodes = proof.witness.nodeKeys.map((key) => store.getNode(key)!.id)
      const steps = proof.witness.edgeKeys.map((key) => {
        const { id, source, target } = store.getEdge(key)!
        return { id, source, target }
      })
      return [{ id, source, target, nodes, steps }]
    })
    return {
      hidden,
      limited,
      bridges,
      report: view.projectionReport,
      visibleNodes: view.nodes.map(({ id, label }) => ({ id, label })),
      originals: view.provenance.edges.flatMap((entry) => {
        if (entry.kind !== 'source') return []
        const { id, source, target, directed } = visibleEdges.get(
          entry.visibleKey
        )!
        return [{ id, source, target, directed }]
      })
    }
  }

  function apply(next: readonly GraphId[], cap: boolean) {
    const result = engine.setViewConfiguration(
      next.length
        ? [
            {
              id: 'hide-transfer-relays',
              kind: 'node-filter',
              predicate: (node) => !next.includes(node.id)
            }
          ]
        : [],
      undefined,
      next.length
        ? {
            ...projection,
            viaNodeIds: next,
            maxOutputEdges: cap ? 1 : projection.maxOutputEdges
          }
        : null
    )
    if (!result.ok) throw result.error
    hidden = next
    limited = cap
    return read()
  }
  return {
    read,
    source: () => store.snapshot(),
    hideRelays: () => apply(relayIds, limited),
    reset: () => apply([], false),
    limit: (enabled: boolean) => apply(hidden, enabled),
    reveal(shown: ReturnType<typeof read>['bridges'][number]) {
      const current = read()
      const bridge = current.bridges.find((edge) => edge.id === shown.id)
      // An alternate witness can have the same terminal pair and virtual ID.
      if (
        !bridge ||
        bridge.steps.length !== shown.steps.length ||
        bridge.steps.some((step, index) => step.id !== shown.steps[index].id)
      )
        return current
      return apply(
        hidden.filter((key) => !bridge.nodes.includes(key)),
        limited
      )
    },
    destroy: () => engine.destroy()
  }
}

export function RelayBridgeExplorer() {
  const host = useRef<HTMLDivElement>(null)
  const visibleHeading = useRef<HTMLHeadingElement>(null)
  const controller = useRef<ReturnType<
    typeof createRelayBridgeInspector
  > | null>(null)
  const [view, setView] =
    useState<
      ReturnType<ReturnType<typeof createRelayBridgeInspector>['read']>
    >()
  useEffect(() => {
    const inspector = createRelayBridgeInspector(host.current!)
    controller.current = inspector
    setView(inspector.read())
    return () => {
      controller.current = null
      inspector.destroy()
    }
  }, [])
  return (
    <section aria-label="Transfer connections">
      <h1>Trace a hidden relay</h1>
      <p>
        Hide the two relays to see which print-room jobs still connect through
        them. Solid links are originals. A dashed virtual link has one shortest
        directed witness within three hops. Parallel transfers and equally short
        alternatives can exist.
      </p>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.6rem',
          alignItems: 'center'
        }}
      >
        <button
          type="button"
          disabled={!view}
          onClick={() => setView(controller.current!.hideRelays())}
        >
          Hide both relays
        </button>
        <button
          type="button"
          disabled={!view}
          onClick={() => setView(controller.current!.reset())}
        >
          Show all originals
        </button>
        <label>
          <input
            type="checkbox"
            disabled={!view}
            checked={view?.limited ?? false}
            onChange={(event) =>
              setView(controller.current!.limit(event.currentTarget.checked))
            }
          />{' '}
          Limit to one virtual link
        </label>
      </div>
      <div
        ref={host}
        style={{
          position: 'relative',
          height: 230,
          width: '100%',
          minWidth: 0
        }}
        role="img"
        aria-label="Transfer graph. The nodes, original links and virtual links are listed below."
      />
      {view && (
        <>
          <p role="status">
            Hidden relays: {view.hidden.length}. Virtual links:{' '}
            {view.bridges.length}.{' '}
            {view.report && !view.report.complete
              ? 'Partial results (' +
                view.report.limitedBy.join(', ') +
                '). Additional links may exist.'
              : ''}
          </p>
          <h2 ref={visibleHeading} tabIndex={-1}>
            Visible nodes
          </h2>
          <ul aria-label="Visible nodes">
            {view.visibleNodes.map((node) => (
              <li key={node.id}>
                {node.label} (<code>{node.id}</code>)
              </li>
            ))}
          </ul>
          <h2>Virtual connections</h2>
          <p>
            Open a link to inspect its original transfers. Revealing a witness
            restores the relays on that path.
          </p>
          {view.bridges.map((bridge) => (
            <details key={bridge.id}>
              <summary>
                Virtual link {bridge.source} → {bridge.target}
              </summary>
              <p>Witness nodes · {bridge.nodes.join(' → ')}</p>
              <ol aria-label={'Original transfers to ' + bridge.target}>
                {bridge.steps.map((step) => (
                  <li key={step.id}>
                    <code>{step.id}</code> · {step.source} → {step.target}
                  </li>
                ))}
              </ol>
              <button
                type="button"
                onClick={() => {
                  setView(controller.current!.reveal(bridge))
                  visibleHeading.current?.focus()
                }}
              >
                Reveal this path
              </button>
            </details>
          ))}
          <h2>Original connections</h2>
          <ul aria-label="Original connections">
            {view.originals.map((edge) => (
              <li key={edge.id}>
                <code>{edge.id}</code> · {edge.source}{' '}
                {edge.directed ? '→' : '↔'} {edge.target}
                {!edge.directed ? ' (undirected)' : ''}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
