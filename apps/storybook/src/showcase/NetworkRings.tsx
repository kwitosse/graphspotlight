import { useMemo, useState } from 'react'
import { createCircularLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { Choice } from '../Example'
import { useLook } from './look'

/** Each line is a cable run through several sites. */
const cables = [
  'Oslo > Bergen > Trondheim > Tromsø > Kiruna > Oulu > Helsinki > Turku > Stockholm > Oslo',
  'Bergen > Stockholm',
  'Oslo > Hamburg',
  'Hamburg > Berlin > Prague > Vienna > Munich > Zurich > Cologne > Hamburg',
  'Berlin > Munich',
  'Zurich > Milan',
  'Milan > Turin > Genoa > Pisa > Bologna > Milan',
  'Tromsø > Alta > Kirkenes',
  'Alta > Hammerfest',
  'Vienna > Graz',
  'Vienna > Budapest > Szeged',
  'Budapest > Debrecen',
  'Pisa > Rome > Naples',
  'Rome > Bari'
]
const links = cables.flatMap((cable) => {
  const sites = cable.split(' > ')
  return sites.slice(1).map((target, index) => [sites[index], target])
})
const graph = {
  nodes: [...new Set(links.flat())].map((id) => ({ id, label: id })),
  edges: links.map(([source, target]) => ({
    id: `${source}-${target}`,
    source,
    target,
    directed: false
  }))
}
const options = [
  { value: 'parts', label: 'One circle per ring' },
  { value: 'one', label: 'One circle' }
] as const

export function NetworkRings() {
  const look = useLook()
  const [circles, setCircles] = useState<'one' | 'parts'>('parts')
  const layout = useMemo(() => createCircularLayout({ circles }), [circles])

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Circles"
          options={options}
          value={circles}
          onChange={setCircles}
        />
      </div>
      <Graph
        className="surface"
        ariaLabel="Cable network"
        graph={graph}
        layout={layout}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
      />
      <p className="status" role="status">
        {circles === 'parts'
          ? 'Each ring is a circle. Lines without a second way are on the outside.'
          : 'All sites share one circle, so the rings are hard to see.'}
      </p>
    </>
  )
}
