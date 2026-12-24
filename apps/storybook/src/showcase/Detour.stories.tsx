import { Example } from '../Example'
import { AlpineRoute } from './Detour'
import source from './Detour?raw'

export default { title: 'Analysis/What-if', id: 'closed-road' }

export const RerouteClosedRoad = {
  name: 'Reroute when a road closes',
  render: () => (
    <Example
      title="Reroute when a road closes"
      lead="Find the fastest way again as soon as a connection drops out."
      hint="Click the blue road between Chur and Bellinzona to close it."
      source={source}
    >
      <AlpineRoute />
    </Example>
  )
}
