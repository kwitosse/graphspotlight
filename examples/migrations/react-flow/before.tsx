import { useCallback, useState } from 'react'
import { createRoot } from 'react-dom/client'
import dagre from '@dagrejs/dagre'
import {
  MarkerType,
  ReactFlow,
  useEdgesState,
  useNodesState,
  type Edge,
  type Node
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import * as data from './data'
import type { Service } from './data'
import '../style.css'

const width = 150
const height = 40
const colors = { ok: '#16a34a', slow: '#d97706', down: '#dc2626' }

// React Flow draws nodes where you put them. Dagre computes the positions.
function arrange(nodes: Node<Service>[], edges: Edge[]) {
  const graph = new dagre.graphlib.Graph().setDefaultEdgeLabel(() => ({}))
  graph.setGraph({ rankdir: 'TB' })
  nodes.forEach((node) => graph.setNode(node.id, { width, height }))
  edges.forEach((edge) => graph.setEdge(edge.source, edge.target))
  dagre.layout(graph)
  return nodes.map((node) => {
    const { x, y } = graph.node(node.id)
    return {
      ...node,
      position: { x: x - width / 2, y: y - height / 2 },
      style: { width, height, borderColor: colors[node.data.status] }
    }
  })
}

const defaultEdgeOptions = { markerEnd: { type: MarkerType.ArrowClosed } }

function App() {
  const [nodes, setNodes, onNodesChange] = useNodesState(
    arrange(data.nodes, data.edges)
  )
  const [edges, setEdges, onEdgesChange] = useEdgesState(data.edges)
  const [details, setDetails] = useState('Select a service.')

  const addPayments = useCallback(() => {
    const nextEdges = [...edges, data.paymentsCall]
    setEdges(nextEdges)
    setNodes(arrange([...nodes, data.payments], nextEdges))
  }, [edges, nodes, setEdges, setNodes])

  return (
    <>
      <div className="graph">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          defaultEdgeOptions={defaultEdgeOptions}
          onNodeClick={(_event, node) =>
            setDetails(`${node.data.label}: ${node.data.status}`)
          }
          nodesConnectable={false}
          fitView
        />
      </div>
      <button disabled={nodes.length > 6} onClick={addPayments}>
        Add Payments
      </button>
      <p aria-live="polite">{details}</p>
    </>
  )
}

createRoot(document.querySelector('#root')!).render(<App />)
