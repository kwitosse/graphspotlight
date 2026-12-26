import type { Neo4jValue } from '@graphspotlight/adapter-neo4j'
import type { GraphId } from '@graphspotlight/core'
import type { Selection } from './GraphView'
import { Icon } from './Icon'
import { KindIcon } from './KindIcon'
import { toWords, type KnowledgeGraph } from './neo4j/toGraph'
import { loadLabel } from './labels'
import type { LoadStatus } from './useKnowledgeGraph'

interface InspectorProps {
  graph: KnowledgeGraph
  selection: Selection
  loads: ReadonlyMap<string, LoadStatus>
  onShow(id: string): void
  onExpand(id: string): void
  onUtilization(id: string, value: number): void
}

export function Inspector(props: InspectorProps) {
  return (
    <aside className="inspector" aria-label="Details">
      {props.selection?.type === 'node' ? (
        <NodeDetails {...props} id={props.selection.id} />
      ) : props.selection?.type === 'edge' ? (
        <EdgeDetails {...props} id={props.selection.id} />
      ) : (
        <Help />
      )}
    </aside>
  )
}

function Help() {
  return (
    <>
      <h2>Nothing selected</h2>
      <dl>
        <dt>Click</dt>
        <dd>Show details</dd>
        <dt>Double-click</dt>
        <dd>Load the neighbors of a node</dd>
        <dt>Right-click</dt>
        <dd>More actions</dd>
        <dt>+3</dt>
        <dd>Relationships that are not loaded yet</dd>
      </dl>
    </>
  )
}

function NodeDetails(props: InspectorProps & { id: string }) {
  const { graph, id, loads, onShow, onExpand, onUtilization } = props
  const node = graph.nodes.find((item) => item.id === id)
  if (!node?.data) return null
  const { kind, properties, degree } = node.data
  const attached = (graph.edges ?? []).filter(
    ({ source, target }) => source === id || target === id
  )
  const missing = degree - attached.length
  const status = loads.get(id)
  // Each direction of a relationship type gets its own list.
  // Lists with sliders come first.
  const groups = Map.groupBy(
    attached.toSorted(
      (a, b) =>
        Number(b.data!.utilization !== undefined) -
        Number(a.data!.utilization !== undefined)
    ),
    ({ source, data }) => `${source === id ? 'out' : 'in'} ${data!.type}`
  )
  return (
    <>
      <p className="kind">
        <KindIcon kind={kind} /> {kind}
      </p>
      <h2>{node.label}</h2>
      <Properties of={properties} />
      <div className="load">
        {missing > 0 ? (
          <button
            type="button"
            className="button primary"
            disabled={status === 'loading'}
            onClick={() => onExpand(id)}
          >
            {status === 'loading'
              ? 'Loading…'
              : typeof status === 'object'
                ? 'Try again'
                : loadLabel(missing)}
          </button>
        ) : (
          <p>All {degree} relationships are loaded.</p>
        )}
        {typeof status === 'object' && (
          <p role="alert">Could not load the neighbors. {status.error}</p>
        )}
      </div>
      {[...groups].map(([key, edges]) => (
        <section key={key}>
          <h3>
            <Icon name={edges[0]!.source === id ? 'out' : 'in'} size={16} />
            {toWords(edges[0]!.data!.type)}
            <small>{edges.length}</small>
          </h3>
          <ul>
            {edges.map(({ id: edgeId, source, target, data }) => {
              const other = source === id ? target : source
              return (
                <li key={edgeId}>
                  <NodeButton
                    graph={graph}
                    id={String(other)}
                    onShow={onShow}
                  />
                  <UtilizationSlider
                    label={`Utilization of ${toWords(data!.type)} ${nameOf(graph, other)}`}
                    value={data!.utilization}
                    onChange={(value) => onUtilization(String(edgeId), value)}
                  />
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </>
  )
}

function EdgeDetails({
  graph,
  id,
  onShow,
  onUtilization
}: InspectorProps & { id: string }) {
  const edge = graph.edges?.find((item) => item.id === id)
  if (!edge?.data) return null
  return (
    <>
      <p className="kind">Relationship</p>
      <h2>{toWords(edge.data.type)}</h2>
      <Properties of={edge.data.properties} />
      {edge.data.utilization !== undefined && (
        <section>
          <h3>Utilization</h3>
          <UtilizationSlider
            large
            label="Utilization"
            value={edge.data.utilization}
            onChange={(value) => onUtilization(id, value)}
          />
        </section>
      )}
      <section>
        <h3>From</h3>
        <NodeButton graph={graph} id={String(edge.source)} onShow={onShow} />
      </section>
      <section>
        <h3>To</h3>
        <NodeButton graph={graph} id={String(edge.target)} onShow={onShow} />
      </section>
    </>
  )
}

/** Moves the fill of one pipe. Shows nothing for relationships without a value. */
function UtilizationSlider(props: {
  label: string
  value: number | undefined
  large?: boolean
  onChange(value: number): void
}) {
  if (props.value === undefined) return null
  const classes = [
    'utilization',
    props.large && 'large',
    props.value >= 90 && 'high'
  ]
  return (
    <div className={classes.filter(Boolean).join(' ')}>
      <input
        className="range"
        type="range"
        min="0"
        max="100"
        aria-label={props.label}
        aria-valuetext={`${props.value} percent`}
        style={{ '--fill': `${props.value}%` } as React.CSSProperties}
        value={props.value}
        onChange={(event) => props.onChange(event.target.valueAsNumber)}
      />
      <output>{props.value} %</output>
    </div>
  )
}

function nameOf(graph: KnowledgeGraph, id: GraphId): string {
  return graph.nodes.find((node) => node.id === id)?.label ?? String(id)
}

function NodeButton(props: {
  graph: KnowledgeGraph
  id: string
  onShow(id: string): void
}) {
  const node = props.graph.nodes.find((item) => item.id === props.id)
  if (!node?.data) return null
  return (
    <button
      type="button"
      className="node-button"
      onClick={() => props.onShow(props.id)}
    >
      <KindIcon kind={node.data.kind} />
      <span>{node.label}</span>
    </button>
  )
}

function Properties({ of }: { of: Record<string, Neo4jValue> }) {
  // The heading shows the name or title, the slider shows the utilization.
  const rows = Object.entries(of).filter(
    ([key]) => !['name', 'title', 'utilization'].includes(key)
  )
  if (rows.length === 0) return null
  return (
    <dl>
      {rows.map(([key, value]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>{toText(value)}</dd>
        </div>
      ))}
    </dl>
  )
}

function toText(value: Neo4jValue): string {
  if (Array.isArray(value)) return value.map(toText).join(', ')
  // A point, such as { srid: 4326, x: 13.4, y: 52.5 }.
  if (typeof value === 'object' && value !== null)
    return `${toText(value.x ?? null)}, ${toText(value.y ?? null)}`
  return String(value)
}
