import { useMemo, useState } from 'react'
import {
  createAutoLayout,
  type AutoLayoutReport
} from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { Choice } from '../Example'
import { useLook } from './look'

type Data = 'bread' | 'water' | 'neighbors'

/** Each line is a path. All steps on it are linked. */
const paths: Record<Data, string[]> = {
  bread: [
    'Flour > Dough > Rest > Shape > Bake > Bread',
    'Water > Dough',
    'Salt > Dough',
    'Starter > Dough',
    'Heat the oven > Bake',
    'Seeds > Shape'
  ],
  water: [
    'Sea > Vapor > Cloud > Rain > River > Sea',
    'Cloud > Snow > River',
    'Rain > Groundwater > River'
  ],
  neighbors: [
    'Ada > Ben > Cleo > Ada > Dan > Ben',
    'Cleo > Dan > Eva > Finn > Gus > Eva',
    'Finn > Hana > Gus',
    'Hana > Ivo > Jun > Hana'
  ]
}
const options = [
  { value: 'bread', label: 'Bread' },
  { value: 'water', label: 'Water' },
  { value: 'neighbors', label: 'Neighbors' }
] as const

function graphOf(data: Data) {
  const links = paths[data].flatMap((path) => {
    const steps = path.split(' > ')
    return steps.slice(1).map((target, index) => [steps[index], target])
  })
  return {
    nodes: [...new Set(links.flat())].map((id) => ({ id, label: id })),
    edges: links.map(([source, target]) => ({
      id: `${source}-${target}`,
      source,
      target,
      // Neighbors know each other, so their lines have no arrows.
      directed: data !== 'neighbors'
    }))
  }
}

function explain({ arrangement, reason }: AutoLayoutReport): string {
  if (arrangement === 'layered')
    return 'In layers, because the arrows have a clear direction.'
  if (reason === 'cycles')
    return 'Without layers, because the arrows lead back to the start.'
  if (reason === 'no-direction')
    return 'Without layers, because the lines have no direction.'
  return 'Without layers, because that is easier to read here.'
}

export function LetItChoose() {
  const look = useLook()
  const [data, setData] = useState<Data>('bread')
  const [report, setReport] = useState<AutoLayoutReport>()
  const graph = useMemo(() => graphOf(data), [data])
  const layout = useMemo(() => createAutoLayout({ onReport: setReport }), [])

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Data"
          options={options}
          value={data}
          onChange={setData}
        />
      </div>
      <Graph
        className="surface"
        ariaLabel={options.find(({ value }) => value === data)!.label}
        graph={graph}
        layout={layout}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
      />
      <p className="status" role="status">
        {report && explain(report)}
      </p>
    </>
  )
}
