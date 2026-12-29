import { useMemo, useState } from 'react'
import { createOrganicLayout, type OrganicShape } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { useLook, type Tone } from './look'

type Kind = 'Switch' | 'Laptop' | 'Phone' | 'Printer' | 'Camera'
const tones: Record<Kind, Tone> = {
  Switch: 'blue',
  Laptop: 'teal',
  Phone: 'violet',
  Printer: 'amber',
  Camera: 'red'
}
const shapes: Record<OrganicShape, string> = {
  stars: 'Stars',
  chains: 'Chains',
  rings: 'Rings'
}
const names = Object.keys(shapes) as OrganicShape[]

/** Made-up office: switches in a ring, their devices, and a row of cameras. */
function createOffice() {
  const nodes: { id: string; label: string; data: { kind: Kind } }[] = []
  const edges: { id: string; source: string; target: string }[] = []
  const add = (id: string, kind: Kind, ...from: string[]) => {
    nodes.push({ id, label: id, data: { kind } })
    for (const source of from)
      edges.push({ id: `${source} to ${id}`, source, target: id })
  }
  const kinds: Kind[] = ['Laptop', 'Phone', 'Laptop', 'Printer', 'Phone']
  const devices = (floor: string, count: number) => {
    for (let index = 0; index < count; index++) {
      const kind = kinds[index % kinds.length]!
      add(`${kind} ${floor}-${index + 1}`, kind, `Switch ${floor}`)
    }
  }
  for (let floor = 1; floor <= 8; floor++)
    add(
      `Switch ${floor}`,
      'Switch',
      ...(floor > 1 ? [`Switch ${floor - 1}`] : []),
      ...(floor === 8 ? ['Switch 1'] : [])
    )
  add('Switch A', 'Switch', 'Switch 2')
  devices('A', 16)
  add('Switch B', 'Switch', 'Switch 5')
  devices('B', 34)
  devices('7', 5)
  add('Camera 1', 'Camera', 'Switch 4')
  for (let camera = 2; camera <= 6; camera++)
    add(`Camera ${camera}`, 'Camera', `Camera ${camera - 1}`)
  add('Switch C', 'Switch', 'Camera 6')
  devices('C', 9)
  return { nodes, edges }
}
const graph = createOffice()

export function OrganicShapes() {
  const look = useLook()
  const [active, setActive] = useState(names)
  const [sorted, setSorted] = useState(true)
  const layout = useMemo(
    () =>
      createOrganicLayout<{ kind: Kind }>({
        shapes: active,
        ...(sorted && { leafOrder: 'kind' })
      }),
    [active, sorted]
  )
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'kind',
          appearance: ({ data }: { data?: { kind: Kind } }) => ({
            node: {
              ...look.tones[tones[data!.kind]],
              radius: data!.kind === 'Switch' ? 18 : 11
            },
            label: { visible: false }
          })
        }
      ]
    }),
    [look]
  )
  return (
    <>
      <div className="toolbar">
        {names.map((name) => (
          <label key={name}>
            <input
              type="checkbox"
              checked={active.includes(name)}
              onChange={({ target }) =>
                setActive(
                  names.filter((other) =>
                    other === name ? target.checked : active.includes(other)
                  )
                )
              }
            />
            {shapes[name]}
          </label>
        ))}
        <label>
          <input
            type="checkbox"
            checked={sorted}
            onChange={({ target }) => setSorted(target.checked)}
          />
          Sort devices by type
        </label>
        <ul className="legend end">
          {(Object.keys(tones) as Kind[]).map((kind) => (
            <li key={kind}>
              <i
                style={{
                  background: look.tones[tones[kind]].fill,
                  borderColor: look.tones[tones[kind]].stroke
                }}
              />
              {kind}
            </li>
          ))}
        </ul>
      </div>
      <Graph
        className="surface"
        ariaLabel="Switches, computers, phones and cameras of an office"
        graph={graph}
        layout={layout}
        layoutOptions={{ animate: true, measureNodes: {} }}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        highlightNeighbors
        tooltip
        fitToViewOnLayout={{ padding: 20, extent: 'rendered' }}
      />
      <p className="status" role="status">
        {active.length > 0
          ? `Clear shapes for ${active.join(', ')}.`
          : 'No shapes: the forces alone decide.'}
      </p>
    </>
  )
}
