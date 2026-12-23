import { useMemo, useState } from 'react'
import { Graph, type GraphStyleRules } from '@graphspotlight/react'
import { Choice } from '../Example'
import { useLook, type Tone } from './look'

type House = 'Montague' | 'Capulet' | 'Verona'
type Bond = 'family' | 'love' | 'friends' | 'kills'
type Show = 'all' | 'love' | 'kills'

// A phone shows the cast upright.
const upright = window.innerWidth < 600
const cast = (id: string, house: House, x: number, y: number) => ({
  id,
  label: id,
  position: upright ? { x: y * 1.1, y: x } : { x, y },
  data: { house }
})
const graph = {
  nodes: [
    cast('Romeo', 'Montague', -90, 0),
    cast('Lord Montague', 'Montague', -300, -110),
    cast('Benvolio', 'Montague', -310, 90),
    cast('Mercutio', 'Verona', -110, 170),
    cast('Juliet', 'Capulet', 110, 0),
    cast('Lord Capulet', 'Capulet', 310, -110),
    cast('Tybalt', 'Capulet', 150, 170),
    cast('Nurse', 'Capulet', 340, 90),
    cast('Paris', 'Verona', 0, -165),
    cast('Friar Laurence', 'Verona', -190, -175)
  ],
  edges: (
    [
      ['Romeo', 'Juliet', 'love'],
      ['Paris', 'Juliet', 'love'],
      ['Lord Montague', 'Romeo', 'family'],
      ['Lord Montague', 'Benvolio', 'family'],
      ['Lord Capulet', 'Juliet', 'family'],
      ['Tybalt', 'Juliet', 'family'],
      ['Romeo', 'Benvolio', 'friends'],
      ['Romeo', 'Mercutio', 'friends'],
      ['Friar Laurence', 'Romeo', 'friends'],
      ['Nurse', 'Juliet', 'friends'],
      ['Tybalt', 'Mercutio', 'kills'],
      ['Romeo', 'Tybalt', 'kills'],
      ['Romeo', 'Paris', 'kills']
    ] as [string, string, Bond][]
  ).map(([source, target, bond]) => ({
    id: `${source} ${bond} ${target}`,
    source,
    target,
    data: { bond }
  }))
}
const houses: Record<House, Tone> = {
  Montague: 'blue',
  Capulet: 'amber',
  Verona: 'gray'
}

export function LineStyles() {
  const look = useLook()
  const [show, setShow] = useState<Show>('all')
  const { tones } = look

  const styleRules = useMemo((): GraphStyleRules<
    { house: House },
    { bond: Bond }
  > => {
    const lines = {
      family: { stroke: tones.gray.stroke, strokeWidth: 1.5 },
      friends: {
        stroke: tones.teal.stroke,
        strokeWidth: 2,
        strokeDash: [2, 6]
      },
      love: {
        stroke: '#d6447f',
        strokeWidth: 5,
        startMarker: { shape: 'circle', size: 14 },
        endMarker: { shape: 'circle', size: 14 }
      },
      kills: {
        stroke: tones.red.stroke,
        strokeWidth: 2.5,
        strokeDash: [10, 5],
        endMarker: { shape: 'triangle', size: 15 }
      }
    } as const
    return {
      nodes: [
        {
          id: 'house',
          appearance: ({ data }) => ({ node: tones[houses[data!.house]] })
        }
      ],
      edges: [
        {
          id: 'bond',
          appearance: ({ data }) => ({
            edge: {
              endMarker: { shape: 'none' },
              ...lines[data!.bond],
              opacity: show === 'all' || show === data!.bond ? 1 : 0.18
            }
          })
        }
      ]
    }
  }, [tones, show])

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Focus on"
          options={[
            { value: 'all', label: 'Everything' },
            { value: 'love', label: 'Love' },
            { value: 'kills', label: 'Feud' }
          ]}
          value={show}
          onChange={setShow}
        />
        <ul className="legend end">
          <Line name="loves" color="#d6447f" width={5} />
          <Line name="kills" color={tones.red.stroke} width={2.5} dash="10 5" />
          <Line name="family" color={tones.gray.stroke} width={1.5} />
          <Line name="friends" color={tones.teal.stroke} width={2} dash="2 5" />
        </ul>
      </div>
      <Graph
        className="surface"
        ariaLabel="Characters in Romeo and Juliet"
        graph={graph}
        graphUpdatePolicy="preserve"
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
      />
    </>
  )
}

function Line(props: {
  name: string
  color: string
  width: number
  dash?: string
}) {
  return (
    <li>
      <svg width="34" height="10" aria-hidden="true">
        <path
          d="M0 5h34"
          stroke={props.color}
          strokeWidth={props.width}
          strokeDasharray={props.dash}
        />
      </svg>{' '}
      {props.name}
    </li>
  )
}
