import { useMemo, useState } from 'react'
import { Graph, type GraphStyleRules } from '@graphspotlight/react'
import { Choice } from '../Example'
import { useLook, type Tone } from './look'

type Region = 'North' | 'West' | 'East' | 'South'
interface Country {
  region: Region
  people: number
  area: number
}
// Region, place on the map, million people and thousand square kilometers.
const countries: [string, Region, number, number, number, number][] = [
  ['Norway', 'North', -60, -300, 5.6, 385],
  ['Sweden', 'North', 50, -270, 10.6, 450],
  ['Finland', 'North', 200, -310, 5.6, 338],
  ['Denmark', 'North', -40, -160, 6, 43],
  ['Netherlands', 'West', -170, -100, 18, 42],
  ['Belgium', 'West', -230, -20, 11.8, 31],
  ['France', 'West', -250, 100, 68, 551],
  ['Germany', 'West', -40, -30, 84, 358],
  ['Switzerland', 'West', -110, 90, 9, 41],
  ['Austria', 'West', 60, 80, 9.2, 84],
  ['Poland', 'East', 140, -90, 37, 312],
  ['Czechia', 'East', 90, 0, 10.9, 79],
  ['Hungary', 'East', 180, 80, 9.6, 93],
  ['Romania', 'East', 310, 90, 19, 238],
  ['Spain', 'South', -390, 200, 48.6, 506],
  ['Portugal', 'South', -510, 220, 10.6, 92],
  ['Italy', 'South', -20, 220, 59, 301]
]
const borders =
  'Norway-Sweden Norway-Finland Sweden-Finland Germany-Denmark Germany-Netherlands ' +
  'Netherlands-Belgium Belgium-France Belgium-Germany France-Germany France-Switzerland ' +
  'France-Spain France-Italy Spain-Portugal Germany-Switzerland Germany-Austria ' +
  'Germany-Czechia Germany-Poland Poland-Czechia Czechia-Austria Austria-Switzerland ' +
  'Austria-Hungary Austria-Italy Switzerland-Italy Hungary-Romania'
// A phone is narrow, so the map gets taller.
const narrow = window.innerWidth < 600 ? 0.62 : 1
const graph = {
  nodes: countries.map(([id, region, x, y, people, area]) => ({
    id,
    label: id,
    position: { x: x * narrow, y: y / narrow },
    data: { region, people, area }
  })),
  edges: borders.split(' ').map((id) => {
    const [source, target] = id.split('-')
    return { id, source, target, directed: false }
  })
}
const tones: Record<Region, Tone> = {
  North: 'teal',
  West: 'blue',
  East: 'violet',
  South: 'amber'
}

export function DataStyles() {
  const look = useLook()
  const [size, setSize] = useState<'people' | 'area'>('people')
  // A rule reads the record of each node and returns how it should look.
  const styleRules = useMemo(
    (): GraphStyleRules<Country> => ({
      nodes: [
        {
          id: 'country',
          appearance: ({ data }) => ({
            node: {
              ...look.tones[tones[data!.region]],
              radius:
                size === 'people'
                  ? 6 + Math.sqrt(data!.people) * 4.4
                  : 6 + Math.sqrt(data!.area) * 1.75
            }
          })
        }
      ]
    }),
    [look, size]
  )
  return (
    <>
      <div className="toolbar">
        <Choice
          label="Size"
          options={[
            { value: 'people', label: 'Population' },
            { value: 'area', label: 'Land area' }
          ]}
          value={size}
          onChange={setSize}
        />
        <ul className="legend end">
          {Object.entries(tones).map(([region, tone]) => (
            <li key={region}>
              <i
                style={{
                  color: look.tones[tone].stroke,
                  background: look.tones[tone].fill
                }}
              />
              {region}
            </li>
          ))}
        </ul>
      </div>
      <Graph
        className="surface"
        ariaLabel="Neighboring countries in Europe"
        graph={graph}
        graphUpdatePolicy="preserve"
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        fitToViewOnLayout={{ padding: 20, extent: 'rendered' }}
      />
      <p className="status" role="status">
        {size === 'people'
          ? 'Germany has the most people, 84 million.'
          : 'France is the largest. Sweden is far bigger than its population suggests.'}
      </p>
    </>
  )
}
