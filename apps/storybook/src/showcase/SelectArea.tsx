import { useMemo, useState } from 'react'
import { Graph, type GraphId } from '@graphspotlight/react'
import { Choice } from '../Example'
import { useLook } from './look'

/** Street, x, y and the number of parcels to deliver there. */
const stops = [
  ['Mill Lane', -330, -90, 6],
  ['Oak Street', -240, -140, 12],
  ['Castle Hill', -230, -30, 4],
  ['Rose Court', -320, 40, 9],
  ['Bridge Road', -140, -80, 15],
  ['Station Square', -60, -140, 21],
  ['Market Place', -30, -30, 18],
  ['Old Harbour', -200, 90, 7],
  ['Quay Side', -90, 110, 11],
  ['Park View', 70, -110, 5],
  ['School Lane', 90, 10, 8],
  ['River Walk', 40, 110, 13],
  ['Hill Top', 190, -140, 3],
  ['Church Street', 210, -40, 16],
  ['Garden Way', 180, 90, 10],
  ['Lake Drive', 310, -90, 6],
  ['Forest Road', 320, 40, 4]
] as const
const roads = [
  'Mill Lane, Oak Street, Bridge Road, Station Square, Park View, Hill Top, Lake Drive, Forest Road, Garden Way, River Walk, Quay Side, Old Harbour, Rose Court, Mill Lane',
  'Mill Lane, Castle Hill, Bridge Road, Market Place, School Lane, Church Street, Lake Drive',
  'Castle Hill, Old Harbour',
  'Market Place, Quay Side',
  'Park View, School Lane, River Walk',
  'Hill Top, Church Street, Garden Way'
]
/** Use the height of a phone and the width of a desktop. */
const [wide, tall] = innerWidth < 600 ? [0.55, 1.5] : [1, 1]
const graph = {
  nodes: stops.map(([id, x, y, parcels]) => ({
    id,
    label: id,
    position: { x: x * wide, y: y * tall },
    data: { parcels }
  })),
  edges: roads.flatMap((road) =>
    road
      .split(', ')
      .slice(1)
      .map((target, index) => {
        const source = road.split(', ')[index]
        return { id: source + ' to ' + target, source, target, directed: false }
      })
  )
}

const sizeByParcels = {
  nodes: graph.nodes.map(({ id, data }) => ({
    id,
    when: (node: { id: GraphId }) => node.id === id,
    appearance: { node: { radius: 11 + data.parcels * 0.8 } }
  }))
}

export function SelectArea() {
  const look = useLook()
  const [shape, setShape] = useState<'rectangle' | 'polygon'>('polygon')
  const [selected, setSelected] = useState<readonly GraphId[]>([
    'Mill Lane',
    'Oak Street',
    'Castle Hill',
    'Rose Court'
  ])
  const selection = useMemo(() => ({ selectedNodeIds: selected }), [selected])
  const interactive = useMemo(
    () => ({
      drag: false,
      regionSelection: { shape, activation: 'background' as const }
    }),
    [shape]
  )
  const parcels = graph.nodes
    .filter(({ id }) => selected.includes(id))
    .reduce((sum, { data }) => sum + data.parcels, 0)

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Draw a"
          options={[
            { value: 'polygon', label: 'Lasso' },
            { value: 'rectangle', label: 'Rectangle' }
          ]}
          value={shape}
          onChange={setShape}
        />
      </div>
      <Graph
        className="surface"
        style={{ cursor: 'crosshair' }}
        ariaLabel="Delivery stops and the roads between them"
        graph={graph}
        theme={look.theme}
        styleRules={sizeByParcels}
        interactionStyles={look.interactionStyles}
        interactive={interactive}
        selection={selection}
        onSelectionChange={(next) => setSelected(next.selectedNodeIds)}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
      />
      <p className="status" role="status">
        {selected.length
          ? `This tour has ${selected.length} ${selected.length === 1 ? 'stop' : 'stops'} and ${parcels} parcels.`
          : 'No stops selected.'}
      </p>
    </>
  )
}
