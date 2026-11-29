import * as React from 'react'
import type { GraphSnapshot } from '@graphspotlight/core'
import {
  investigateGraph,
  type GraphInvestigationResult,
  type GraphInvestigationProjection,
  type GraphInvestigationRequest,
  type InvestigationScope
} from '@graphspotlight/analytics'
import { GraphResultList } from '@graphspotlight/react'
import type { ExplorationTarget } from '@graphspotlight/interactions'
import type { ComponentData, ConnectionData } from './data.js'

export function ExplorerInvestigations(props: {
  source: GraphSnapshot<ComponentData, ConnectionData>
  visible: GraphSnapshot<ComponentData, ConnectionData>
  endpoints: { source: string; target: string }
  projection: GraphInvestigationProjection | null
  onResult(result: GraphInvestigationResult | null): void
  onActivate(target: ExplorationTarget): void
}): React.ReactElement {
  const [scope, setScope] = React.useState<InvestigationScope>('visible')
  const [error, setError] = React.useState<string | null>(null)
  const run = (kind: GraphInvestigationRequest['kind']) => {
    setError(null)
    const request: GraphInvestigationRequest<ConnectionData> =
      kind === 'weighted-path'
        ? {
            kind,
            scope,
            source: props.endpoints.source,
            target: props.endpoints.target
          }
        : kind === 'k-shortest-paths' || kind === 'maximum-flow'
          ? {
              kind,
              scope,
              source: props.endpoints.source,
              target: props.endpoints.target
            }
          : kind === 'communities'
            ? {
                kind,
                scope,
                containingNode: props.endpoints.source,
                options: { projection: 'undirected', seed: 7 }
              }
            : kind === 'critical-connections'
              ? { kind, scope, projection: 'undirected' }
              : kind === 'ranking'
                ? { kind, scope, topK: 5 }
                : { kind, scope }
    try {
      props.onResult(investigateGraph(props.source, props.visible, request))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }
  return (
    <details className="investigation-tools">
      <summary>Dependency investigations</summary>
      <p>
        Uses the path endpoints above. Weighted path, routes and flow use unit
        edge costs and capacities in this fixture. Selection remains independent
        from analysis.
      </p>
      <label>
        Investigation scope{' '}
        <select
          value={scope}
          onChange={(event) =>
            setScope(event.target.value as InvestigationScope)
          }
        >
          <option value="visible">Visible graph</option>
          <option value="source">Source graph</option>
        </select>
      </label>
      <div>
        {(
          [
            'weighted-path',
            'k-shortest-paths',
            'maximum-flow',
            'cycles',
            'critical-connections',
            'communities',
            'ranking'
          ] as const
        ).map((kind) => (
          <button key={kind} onClick={() => run(kind)}>
            {
              {
                'weighted-path': 'Weighted path',
                'k-shortest-paths': 'Top 3 routes',
                'maximum-flow': 'Edge-disjoint routes and minimum cut',
                cycles: 'Dependency cycles',
                'critical-connections': 'Undirected critical connections',
                communities: 'Community containing path source',
                ranking: 'Top 5 PageRank'
              }[kind]
            }
          </button>
        ))}
        <button
          onClick={() => {
            props.onResult(null)
            setError(null)
          }}
        >
          Clear analysis
        </button>
      </div>
      <GraphResultList
        label="Explorer investigation results"
        state={
          error
            ? {
                status: 'error',
                message: `Analysis failed: ${error}. Previous result retained.`,
                rows: props.projection?.rows ?? []
              }
            : (props.projection ?? {
                status: 'idle',
                message: 'Choose an investigation.',
                rows: []
              })
        }
        onActivate={props.onActivate}
      />
    </details>
  )
}
