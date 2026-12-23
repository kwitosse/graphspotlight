import { Example } from '../Example'
import { EnergyFlow } from './EnergyFlow'
import source from './EnergyFlow?raw'

export default { title: 'Nodes and edges/Flow and width', id: 'animated-flow' }

export const ShowMovement = {
  name: 'Animate what flows along edges',
  render: () => (
    <Example
      title="Animate what flows along edges"
      lead="Moving dots show the direction. Wider lines carry more."
      hint="Switch to Evening and watch where the power comes from."
      source={source}
    >
      <EnergyFlow />
    </Example>
  )
}
