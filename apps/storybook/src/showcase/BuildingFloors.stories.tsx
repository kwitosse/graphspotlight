import { Example } from '../Example'
import { BuildingFloors } from './BuildingFloors'
import source from './BuildingFloors?raw'

export default { title: 'Maps and 3D/3D view', id: 'building-floors' }

export const StackFloors = {
  name: 'Stack a building floor by floor',
  render: () => (
    <Example
      title="Stack a building floor by floor"
      lead="See which rooms connect on a floor and which way leads upstairs."
      hint="Drag the building to turn it, then choose a floor."
      source={source}
    >
      <BuildingFloors />
    </Example>
  )
}
