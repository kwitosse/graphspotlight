import type {
  GraphAttributes,
  GraphId,
  GraphLabel,
  Point,
  RawEdge,
  RawGraph,
  RawNode
} from './types.js'
import { validateRawGraph } from './validate.js'

export type RecordAccessor<RecordValue, Result> = (
  record: Readonly<RecordValue>,
  index: number
) => Result

/** Accessors that map one business record to one raw graph node. */
export interface RawNodeRecordMapper<NodeRecord, NodeData = NodeRecord> {
  readonly id: RecordAccessor<NodeRecord, GraphId>
  readonly data?: RecordAccessor<NodeRecord, NodeData | undefined>
  readonly label?: RecordAccessor<NodeRecord, GraphLabel | undefined>
  readonly position?: RecordAccessor<NodeRecord, Point | undefined>
  readonly attributes?: RecordAccessor<NodeRecord, GraphAttributes | undefined>
}

/** Accessors that map one business record to one raw graph edge. */
export interface RawEdgeRecordMapper<EdgeRecord, EdgeData = EdgeRecord> {
  readonly id?: RecordAccessor<EdgeRecord, GraphId | undefined>
  readonly source: RecordAccessor<EdgeRecord, GraphId>
  readonly target: RecordAccessor<EdgeRecord, GraphId>
  readonly data?: RecordAccessor<EdgeRecord, EdgeData | undefined>
  readonly label?: RecordAccessor<EdgeRecord, GraphLabel | undefined>
  readonly directed?: RecordAccessor<EdgeRecord, boolean | undefined>
  readonly attributes?: RecordAccessor<EdgeRecord, GraphAttributes | undefined>
}

/** Stateless record sources and accessors for createRawGraphFromRecords. */
export interface RawGraphRecordsInput<
  NodeRecord,
  EdgeRecord = never,
  NodeData = NodeRecord,
  EdgeData = EdgeRecord
> {
  readonly nodes: Iterable<NodeRecord>
  readonly node: RawNodeRecordMapper<NodeRecord, NodeData>
  readonly edges?: Iterable<EdgeRecord>
  readonly edge?: RawEdgeRecordMapper<EdgeRecord, EdgeData>
}

/** Map business-record iterables into a validated RawGraph without mutation. */
export function createRawGraphFromRecords<
  NodeRecord,
  EdgeRecord = never,
  NodeData = NodeRecord,
  EdgeData = EdgeRecord
>(
  input: RawGraphRecordsInput<NodeRecord, EdgeRecord, NodeData, EdgeData>
): RawGraph<NodeData, EdgeData> {
  const nodes = Array.from(input.nodes, (record, index) =>
    mapNodeRecord(record, index, input.node)
  )
  const edgeRecords = input.edges

  if (edgeRecords !== undefined && input.edge === undefined) {
    throw new TypeError(
      'An edge mapper is required when edge records are provided.'
    )
  }

  const graph: RawGraph<NodeData, EdgeData> = { nodes }
  if (edgeRecords !== undefined && input.edge !== undefined) {
    graph.edges = Array.from(edgeRecords, (record, index) =>
      mapEdgeRecord(record, index, input.edge!)
    )
  }

  validateRawGraph(graph)
  return graph
}

function mapNodeRecord<NodeRecord, NodeData>(
  record: NodeRecord,
  index: number,
  mapper: RawNodeRecordMapper<NodeRecord, NodeData>
): RawNode<NodeData> {
  const node: RawNode<NodeData> = { id: mapper.id(record, index) }
  const data = mapper.data?.(record, index)
  const label = mapper.label?.(record, index)
  const position = mapper.position?.(record, index)
  const attributes = mapper.attributes?.(record, index)

  if (data !== undefined) node.data = data
  if (label !== undefined) node.label = label
  if (position !== undefined) node.position = position
  if (attributes !== undefined) node.attributes = attributes
  return node
}

function mapEdgeRecord<EdgeRecord, EdgeData>(
  record: EdgeRecord,
  index: number,
  mapper: RawEdgeRecordMapper<EdgeRecord, EdgeData>
): RawEdge<EdgeData> {
  const edge: RawEdge<EdgeData> = {
    source: mapper.source(record, index),
    target: mapper.target(record, index)
  }
  const id = mapper.id?.(record, index)
  const data = mapper.data?.(record, index)
  const label = mapper.label?.(record, index)
  const directed = mapper.directed?.(record, index)
  const attributes = mapper.attributes?.(record, index)

  if (id !== undefined) edge.id = id
  if (data !== undefined) edge.data = data
  if (label !== undefined) edge.label = label
  if (directed !== undefined) edge.directed = directed
  if (attributes !== undefined) edge.attributes = attributes
  return edge
}
