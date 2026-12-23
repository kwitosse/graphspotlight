import { useEffect, useRef, useState } from 'react'
import { createGraphStore } from '@graphspotlight/core'
import {
  attributeCoordinates,
  createSpatialRenderer,
  createSpatialSceneSource
} from '@graphspotlight/spatial'
import { Choice } from '../Example'
import { useLook } from './look'

type Point = [number, number, number]
type Atom = { element: string; at: Point }

// Atom positions in ångström, from PubChem.
const caffeine: Atom[] =
  `O .4700 2.5688 .0006;O -3.1271 -.4436 -.0003;N -.9686 -1.3125 0;N 2.2182 .1412 -.0003
N -1.3477 1.0797 -.0001;N 1.4119 -1.9372 .0002;C .8579 .2592 -.0008;C .3897 -1.0264 -.0004
C .0307 1.4220 -.0006;C -1.9061 -.2495 -.0004;C 2.5032 -1.1998 .0003;C -1.4276 -2.6960 .0008
C 3.1926 1.2061 .0003;C -2.2969 2.1881 .0007;H 3.5163 -1.5787 .0008;H -1.0451 -3.1973 -.8937
H -2.5186 -2.7596 .0011;H -1.0447 -3.1963 .8957;H 4.1992 .7801 .0002;H 3.0468 1.8092 -.8992
H 3.0466 1.8083 .9004;H -1.8087 3.1651 -.0003;H -2.9322 2.1027 .8881;H -2.9346 2.1021 -.8849`
    .split(/[;\n]/)
    .map((line) => {
      const [element, x, y, z] = line.split(' ')
      return { element, at: [Number(x), Number(y), Number(z)] }
    })

/** The 60 corners of a football: signs and rotations of three points. */
function buckyball(): Atom[] {
  const golden = (1 + Math.sqrt(5)) / 2
  const corners: Point[] = [
    [0, 1, 3 * golden],
    [1, 2 + golden, 2 * golden],
    [golden, 2, 2 * golden + 1]
  ]
  const atoms = new Map<string, Atom>()
  for (const corner of corners)
    for (let signs = 0; signs < 8; signs++)
      for (let turn = 0; turn < 3; turn++) {
        const signed = corner.map((v, i) => (signs & (1 << i) ? -v : v) * 0.71)
        const at = [0, 1, 2].map((i) => signed[(i + turn) % 3] + 0) as Point
        atoms.set(at.map((v) => v.toFixed(3)).join(), { element: 'C', at })
      }
  return [...atoms.values()]
}

/** Atoms closer than 1.6 Å share a bond. */
function molecule(atoms: Atom[]) {
  const edges = atoms.flatMap((a, i) =>
    atoms.flatMap((b, j) => {
      const distance = Math.hypot(
        ...a.at.map((value, axis) => value - b.at[axis])
      )
      return j > i && distance < 1.6
        ? [{ id: `${i}-${j}`, source: i, target: j, directed: false }]
        : []
    })
  )
  return createGraphStore({
    nodes: atoms.map(({ element, at }, id) => ({
      id,
      label: names[element],
      attributes: { element, x: at[0], y: at[1], z: at[2] }
    })),
    edges
  })
}
const names: Record<string, string> = {
  C: 'Carbon',
  N: 'Nitrogen',
  O: 'Oxygen',
  H: 'Hydrogen'
}
const molecules = {
  buckyball: molecule(buckyball()),
  caffeine: molecule(caffeine)
}

const colorsOf = ({
  tones,
  mode
}: ReturnType<typeof useLook>): Record<string, string> => ({
  C: tones.gray.stroke,
  N: tones.blue.stroke,
  O: tones.red.stroke,
  H: mode === 'dark' ? '#e6edf7' : '#b9c4d6'
})

export function Molecule3D() {
  const look = useLook()
  const host = useRef<HTMLDivElement>(null)
  const [name, setName] = useState<keyof typeof molecules>('buckyball')

  useEffect(() => {
    if (!host.current) return
    const graph = molecules[name]
    const { tones, theme } = look
    const colors = colorsOf(look)
    const scene = createSpatialSceneSource(graph, {
      kind: 'xyz',
      units: 'Å',
      coordinates: attributeCoordinates('x', 'y', 'z')
    })
    const view = createSpatialRenderer({
      container: host.current,
      scene,
      label: 'Molecule in 3D',
      camera: { projection: 'perspective', yaw: 0.6, pitch: 1 },
      labels: 'selection',
      dropLines: false,
      nodeRadius: name === 'caffeine' ? 17 : 11,
      nodeColor: (atom) => colors[String(atom.attributes.element)],
      wheel: 'with-modifier',
      theme: {
        background: look.mode === 'dark' ? '#101924' : '#f6f8fc',
        edge: tones.gray.stroke,
        label: theme.label.fill,
        labelHalo: 'transparent',
        plane: 'transparent',
        planeLabel: 'transparent',
        axisX: 'transparent',
        axisY: 'transparent',
        axisZ: 'transparent'
      },
      // Show the clicked atom together with the atoms it is bonded to.
      onSelectionChange: (atom) =>
        view.setHighlight(
          atom && [atom.id, ...graph.getNeighbors(atom.id).map(({ id }) => id)]
        )
    })
    view.setCamera({
      distance:
        view.getCamera().distance * (window.innerWidth > 700 ? 0.74 : 0.95)
    })
    return () => {
      view.dispose()
      scene.dispose()
    }
  }, [look, name])

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Molecule"
          options={[
            { value: 'buckyball', label: 'Buckyball' },
            { value: 'caffeine', label: 'Caffeine' }
          ]}
          value={name}
          onChange={setName}
        />
        <ul className="legend end">
          {Object.entries(colorsOf(look))
            .slice(0, name === 'caffeine' ? 4 : 1)
            .map(([element, color]) => (
              <li key={element}>
                <i style={{ background: color, borderColor: color }} />
                {names[element]}
              </li>
            ))}
        </ul>
      </div>
      <div ref={host} className="surface" />
    </>
  )
}
