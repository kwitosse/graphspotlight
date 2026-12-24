import { useState } from 'react'
import { Graph, GraphTimeline } from '@graphspotlight/react'

// Invented messages between the services of an invented shop.
const invented = [
  ['Web', 'Orders'],
  ['Orders', 'Stock'],
  ['Orders', 'Payments'],
  ['Payments', 'Bank'],
  ['Orders', 'Email'],
  ['Stock', 'Warehouse'],
  ['Web', 'Search'],
  ['Warehouse', 'Email']
] as const

const message = (index: number, time: Date) => {
  const [source, target] = invented[index]!
  return { id: index, source, target, data: { time } }
}

export function LiveMessages() {
  const [messages, setMessages] = useState(() =>
    [0, 1, 2].map((index) =>
      message(index, new Date(Date.now() - 30_000 + index * 10_000))
    )
  )
  const services = new Set(messages.flatMap((m) => [m.source, m.target]))
  const graph = {
    nodes: [...services].map((id) => ({ id, label: id })),
    edges: messages
  }
  return (
    <>
      <Graph
        graph={graph}
        ariaLabel="Invented messages between services"
        style={{ width: '100%', height: 420 }}
      >
        <GraphTimeline<unknown, { time: Date }>
          edgeTime={(edge) => edge.data?.time}
          formatTime={(time) => new Date(time).toLocaleTimeString()}
        />
      </Graph>
      <button
        type="button"
        disabled={messages.length === invented.length}
        onClick={() =>
          setMessages([...messages, message(messages.length, new Date())])
        }
      >
        Receive a message
      </button>
    </>
  )
}
