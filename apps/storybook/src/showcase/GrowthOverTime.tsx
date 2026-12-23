import { useEffect, useMemo, useState } from 'react'
import { Graph } from '@graphspotlight/react'
import { useLook, type Tone } from './look'

// Country, year it joined and its place on a simplified map.
const countries = [
  ['Germany', 1958, -40, -30],
  ['France', 1958, -230, 90],
  ['Italy', 1958, -80, 190],
  ['Belgium', 1958, -230, -30],
  ['Netherlands', 1958, -140, -110],
  ['Luxembourg', 1958, -130, 40],
  ['Denmark', 1973, -20, -165],
  ['Ireland', 1973, -430, -110],
  ['United Kingdom', 1973, -300, -140],
  ['Greece', 1981, 270, 310],
  ['Spain', 1986, -330, 200],
  ['Portugal', 1986, -440, 230],
  ['Austria', 1995, 30, 100],
  ['Sweden', 1995, 60, -230],
  ['Finland', 1995, 180, -280],
  ['Estonia', 2004, 290, -200],
  ['Latvia', 2004, 290, -120],
  ['Lithuania', 2004, 240, -45],
  ['Poland', 2004, 110, -60],
  ['Czechia', 2004, 60, 20],
  ['Slovakia', 2004, 180, 50],
  ['Hungary', 2004, 170, 140],
  ['Slovenia', 2004, 30, 200],
  ['Malta', 2004, -80, 310],
  ['Cyprus', 2004, 420, 310],
  ['Romania', 2007, 310, 130],
  ['Bulgaria', 2007, 320, 220],
  ['Croatia', 2013, 130, 240]
] as const
const borders = {
  Germany:
    'France Belgium Netherlands Luxembourg Denmark Austria Poland Czechia',
  France: 'Belgium Luxembourg Italy Spain',
  Belgium: 'Netherlands Luxembourg',
  'United Kingdom': 'Ireland',
  Spain: 'Portugal',
  Austria: 'Italy Czechia Slovakia Hungary Slovenia',
  Sweden: 'Finland',
  Latvia: 'Estonia Lithuania',
  Poland: 'Lithuania Czechia Slovakia',
  Slovakia: 'Czechia Hungary',
  Slovenia: 'Italy Hungary Croatia',
  Hungary: 'Romania Croatia',
  Bulgaria: 'Romania Greece'
}
const joined = new Map<unknown, number>(
  countries.map(([id, year]) => [id, year])
)
const left = new Map<unknown, number>([['United Kingdom', 2020]])
const years = [...new Set([...joined.values(), ...left.values()])].sort()

// Phones are tall, so the map is stretched there.
const stretch =
  window.innerWidth < 700 ? { x: 0.42, y: 0.75 } : { x: 0.6, y: 0.5 }

const graph = {
  nodes: countries.map(([id, , x, y]) => ({
    id,
    label: id,
    position: { x: x * stretch.x, y: y * stretch.y }
  })),
  edges: Object.entries(borders).flatMap(([source, neighbors]) =>
    neighbors.split(' ').map((target) => ({
      id: source + '-' + target,
      source,
      target,
      directed: false
    }))
  )
}

export function UnionHistory() {
  const look = useLook()
  const [step, setStep] = useState(years.length - 1)
  const [playing, setPlaying] = useState(false)
  const year = years[step]
  const last = step === years.length - 1

  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(() => {
      if (last) setPlaying(false)
      else setStep(step + 1)
    }, 1100)
    return () => clearTimeout(timer)
  }, [playing, last, step])

  const styleRules = useMemo(() => {
    const isMember = (id: unknown) =>
      joined.get(id)! <= year && year < (left.get(id) ?? Infinity)
    const toneOf = (id: unknown): Tone =>
      left.get(id) === year
        ? 'red'
        : joined.get(id) === year
          ? 'amber'
          : isMember(id)
            ? 'blue'
            : 'gray'
    return {
      nodes: [
        {
          id: 'member',
          appearance: ({ id }: { id: string | number }) => ({
            node: {
              ...look.tones[toneOf(id)],
              radius: toneOf(id) === 'gray' ? 4 : 8.5,
              opacity: toneOf(id) === 'gray' ? 0.5 : 1
            },
            label: { visible: toneOf(id) !== 'gray' }
          })
        }
      ],
      edges: [
        {
          id: 'shared-border',
          appearance: (edge: {
            source: string | number
            target: string | number
          }) => ({
            edge: {
              visible: isMember(edge.source) && isMember(edge.target),
              stroke: look.tones.blue.stroke,
              strokeWidth: 2
            }
          })
        }
      ]
    }
  }, [look, year])

  const joining = countries.filter(([, since]) => since === year)
  const count = countries.filter(
    ([id, since]) => since <= year && year < (left.get(id) ?? Infinity)
  ).length

  return (
    <>
      <div className="toolbar">
        <button
          type="button"
          data-primary
          onClick={() => {
            if (!playing && last) setStep(0)
            setPlaying(!playing)
          }}
        >
          {playing ? 'Pause' : 'Play'}
        </button>
        <label>
          Year
          <input
            type="range"
            min={0}
            max={years.length - 1}
            value={step}
            aria-valuetext={String(year)}
            onChange={(event) => {
              setPlaying(false)
              setStep(event.target.valueAsNumber)
            }}
          />
          <output>{year}</output>
        </label>
        <ul className="legend end">
          {(['amber', 'blue', 'red'] as const).map((tone) => (
            <li key={tone}>
              <i
                style={{
                  background: look.tones[tone].fill,
                  borderColor: look.tones[tone].stroke
                }}
              />
              {{ amber: 'New', blue: 'Member', red: 'Left' }[tone]}
            </li>
          ))}
        </ul>
      </div>
      <Graph
        className="surface"
        ariaLabel="Members of the European Union and the land borders between them"
        graph={graph}
        layout={null}
        theme={look.theme}
        styleRules={styleRules}
        interactive={{ selection: false, drag: false }}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
      />
      <p className="status" role="status">
        {year}, {count} members.{' '}
        {joining.length
          ? 'New: ' + joining.map(([id]) => id).join(', ')
          : [...left.keys()].join(', ') + ' leaves'}
      </p>
    </>
  )
}
