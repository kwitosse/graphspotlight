import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { Graph, type GraphNodeRender } from '@graphspotlight/react'
import { useState } from 'react'

interface Step {
  notes: string[]
}

// An invented bakery morning.
const step = (id: string, ...notes: string[]) => ({
  id,
  label: id,
  data: { notes }
})
const graph = {
  nodes: [
    step('Start the oven', 'Set it to 230 °C.', 'It needs 40 minutes.'),
    step(
      'Knead the dough',
      'Mix flour and water first.',
      'Wait 20 minutes, then add salt.',
      'Knead for 8 minutes.',
      'Stop when it no longer sticks.',
      'Cover it with a cloth.',
      'Let it rest for an hour.'
    ),
    step('Roast the nuts', 'Stir them often.', 'Let them cool down.'),
    step('Shape the loaves', 'Weigh 800 g each.', 'Leave them to rise.'),
    step('Fill the rolls', 'Two spoons each.', 'Close them well.'),
    step('Bake', 'Loaves for 45 minutes.', 'Rolls for 20 minutes.')
  ],
  edges: [
    { source: 'Start the oven', target: 'Bake' },
    { source: 'Knead the dough', target: 'Shape the loaves' },
    { source: 'Knead the dough', target: 'Fill the rolls' },
    { source: 'Roast the nuts', target: 'Fill the rolls' },
    { source: 'Shape the loaves', target: 'Bake' },
    { source: 'Fill the rolls', target: 'Bake' }
  ].map((edge) => ({ ...edge, directed: true }))
}
const layout = createHierarchicalLayout<Step>({
  direction: 'TB',
  rankSpacing: 40
})
const renderNode: GraphNodeRender<Step> = ({ label, data }) => (
  <details
    style={{
      margin: 0,
      width: 190,
      padding: '6px 10px',
      border: '1px solid #94a3b8',
      borderRadius: 8,
      background: '#fff',
      color: '#0f172a'
    }}
  >
    <summary style={{ cursor: 'pointer' }}>{label}</summary>
    <ul style={{ margin: '6px 0', paddingLeft: 18 }}>
      {data?.notes.map((note) => (
        <li key={note}>{note}</li>
      ))}
    </ul>
  </details>
)

export function BakeryMorning() {
  const [makeRoom, setMakeRoom] = useState(true)
  return (
    <>
      <div className="catalog-controls">
        <label>
          <input
            type="checkbox"
            checked={makeRoom}
            onChange={(event) => setMakeRoom(event.target.checked)}
          />{' '}
          Make room for open cards
        </label>
      </div>
      <Graph
        graph={graph}
        layout={layout}
        makeRoom={makeRoom}
        renderNode={renderNode}
        ariaLabel="A morning in the bakery"
        style={{ width: '100%', height: 560 }}
      />
    </>
  )
}
