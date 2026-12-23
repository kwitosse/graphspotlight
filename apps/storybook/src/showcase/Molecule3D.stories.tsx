import { Example } from '../Example'
import { Molecule3D } from './Molecule3D'
import source from './Molecule3D?raw'

export default { title: 'Maps and 3D/3D view', id: 'molecule-3d' }

export const TurnMolecule = {
  name: 'Turn a molecule in 3D',
  render: () => (
    <Example
      title="Turn a molecule in 3D"
      lead="Give every node three coordinates and look at the structure from any side."
      hint="Drag to turn it, then click an atom to see its bonds."
      source={source}
    >
      <Molecule3D />
    </Example>
  )
}
