import { useMemo, useState } from 'react'
import { createLabelParts, labelPartAt } from '@graphspotlight/renderer'
import { Graph, type GraphStyleRules } from '@graphspotlight/react'
import { useLook } from './look'

const books = [
  { id: 'emma', title: 'Emma', author: 'Jane Austen', stock: 12 },
  { id: 'dracula', title: 'Dracula', author: 'Bram Stoker', stock: 3 },
  { id: 'faust', title: 'Faust', author: 'J. W. von Goethe', stock: 0 },
  { id: 'hongloumeng', title: '红楼梦', author: '曹雪芹', stock: 7 },
  { id: 'days', title: 'الأيام', author: 'طه حسين', stock: 2 },
  { id: 'heidi', title: 'Heidi', author: 'Johanna Spyri', stock: 21 }
]
const graph = {
  nodes: books.map((book, at) => ({
    id: book.id,
    label: book.title,
    data: book,
    position: { x: (at % 3) * 220, y: Math.floor(at / 3) * 130 }
  })),
  edges: []
}

// Clicks then say when they hit a label.
const labels = { pickable: true }

export function BookLabels() {
  const look = useLook()
  const [message, setMessage] = useState('Click “order” in a card.')
  const styleRules = useMemo((): GraphStyleRules => {
    const { blue, red, teal, gray } = look.tones
    return {
      nodes: [
        {
          id: 'book',
          appearance: ({ label, data }) => {
            const { author, stock } = data as (typeof books)[number]
            return {
              node: {
                ...gray,
                shape: 'rounded-rect',
                fitLabel: { minWidth: 170, padding: { x: 16, y: 12 } }
              },
              label: {
                backgroundFill: gray.fill,
                fontWeight: '400',
                parts: createLabelParts([
                  { text: label!, fontWeight: '700', size: 1.3 },
                  { text: '\n' + author, size: 0.9 },
                  {
                    text: `\n${stock} left`,
                    color: stock ? teal.stroke : red.stroke,
                    fontWeight: '700'
                  },
                  { text: '   ' },
                  { text: 'order', color: blue.stroke }
                ])
              }
            }
          }
        }
      ]
    }
  }, [look])
  return (
    <>
      <Graph
        className="surface"
        ariaLabel="Books in a shop"
        graph={graph}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        labels={labels}
        onNodeClick={({ nodeId, label, screenPoint }) => {
          const book = books.find(({ id }) => id === nodeId)!
          const part = label && labelPartAt(label, screenPoint)
          setMessage(
            part?.text === 'order'
              ? `You ordered ${book.title}.`
              : `This is ${book.title}.`
          )
        }}
      />
      <p className="status" role="status">
        {message}
      </p>
    </>
  )
}
