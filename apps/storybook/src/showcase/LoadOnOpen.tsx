import { useMemo, useState } from 'react'
import { Graph } from '@graphspotlight/react'
import { useLook, type Tone } from './look'

const planets: Record<string, Tone> = {
  Mercury: 'gray',
  Venus: 'amber',
  Earth: 'blue',
  Mars: 'red',
  Jupiter: 'amber',
  Saturn: 'violet',
  Uranus: 'teal',
  Neptune: 'blue'
}
const largestMoons: Record<string, string[]> = {
  Earth: ['Moon'],
  Mars: ['Phobos', 'Deimos'],
  Jupiter: ['Io', 'Europa', 'Ganymede', 'Callisto'],
  Saturn: ['Titan', 'Rhea', 'Iapetus', 'Dione', 'Enceladus'],
  Uranus: ['Titania', 'Oberon', 'Ariel', 'Umbriel'],
  Neptune: ['Triton', 'Proteus', 'Nereid']
}

/** Stands in for a request to your server. */
async function fetchMoons(planet: string) {
  await new Promise((resolve) => setTimeout(resolve, 700))
  return largestMoons[planet] ?? []
}

const link = (source: string, target: string) => ({
  id: source + ' ' + target,
  source,
  target,
  directed: false
})

// A wide ring for a wide screen, a tall one for a phone.
const wide = window.innerWidth > 700
const ring = wide ? { x: 330, y: 115 } : { x: 130, y: 220 }

/** The planets form a ring. Loaded moons fan out behind their planet. */
function createGraph(moons: Record<string, string[]>, loading?: string) {
  const names = Object.keys(planets)
  const nodes = [{ id: 'Sun', label: 'Sun', position: { x: 0, y: 0 } }]
  const edges = []
  for (const [index, planet] of names.entries()) {
    const angle =
      ((index + (wide ? 0.5 : 0)) / names.length) * Math.PI * 2 - Math.PI / 2
    const at = { x: Math.cos(angle) * ring.x, y: Math.sin(angle) * ring.y }
    const label = planet === loading ? planet + ' is loading…' : planet
    nodes.push({ id: planet, label, position: at })
    edges.push(link('Sun', planet))
    const loaded = moons[planet] ?? []
    for (const [slot, moon] of loaded.entries()) {
      const turn = angle + (slot - (loaded.length - 1) / 2) * 0.62
      nodes.push({
        id: moon,
        label: moon,
        position: {
          x: at.x + Math.cos(turn) * 105,
          y: at.y + Math.sin(turn) * 95
        }
      })
      edges.push(link(planet, moon))
    }
  }
  return { nodes, edges }
}

export function MoonsOnDemand() {
  const look = useLook()
  const [moons, setMoons] = useState({
    Saturn: largestMoons.Saturn
  } as typeof largestMoons)
  const [closed, setClosed] = useState<string[]>([])
  const [loading, setLoading] = useState<string>()
  const [message, setMessage] = useState(
    'Saturn is open. The moons of the other planets are not loaded yet.'
  )

  const graph = useMemo(() => {
    const open = Object.entries(moons).filter(([id]) => !closed.includes(id))
    return createGraph(Object.fromEntries(open), loading)
  }, [moons, closed, loading])

  async function toggle(planet: string) {
    if (!(planet in planets) || loading) return
    if (moons[planet]) {
      const opens = closed.includes(planet)
      setClosed(
        opens ? closed.filter((id) => id !== planet) : [...closed, planet]
      )
      return setMessage(
        opens
          ? `${planet} is open again, without a second request.`
          : `${planet} is closed. Its moons stay in memory.`
      )
    }
    setLoading(planet)
    setMessage(`Loading the moons of ${planet}…`)
    const loaded = await fetchMoons(planet)
    setMoons((known) => ({ ...known, [planet]: loaded }))
    setLoading(undefined)
    setMessage(
      loaded.length
        ? `Loaded for ${planet}: ${loaded.join(', ')}.`
        : `${planet} has no moons.`
    )
  }

  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'body',
          appearance: ({ id }: { id: string | number }) => {
            if (id === 'Sun')
              return { node: { ...look.tones.amber, radius: 38 } }
            const tone = planets[id]
            return tone
              ? { node: { ...look.tones[tone], radius: 24 } }
              : { node: { ...look.tones.gray, radius: 11 } }
          }
        }
      ]
    }),
    [look]
  )

  return (
    <>
      <Graph
        className="surface"
        ariaLabel="Planets and their largest moons"
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={null}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        onReady={(view) => {
          // Leave room for the moons that are not loaded yet.
          const x = ring.x + (wide ? 105 : 70)
          const y = ring.y + 105
          const room = { minX: -x, maxX: x, minY: -y, maxY: y }
          view.getEngine()?.zoomToRectangle(room, { padding: 8 })
        }}
        onNodeClick={({ nodeId }) => void toggle(String(nodeId))}
      />
      <p className="status" role="status">
        {message}
      </p>
    </>
  )
}
