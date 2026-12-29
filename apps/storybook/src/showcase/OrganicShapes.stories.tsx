import { Example } from '../Example'
import { OrganicShapes } from './OrganicShapes'
import source from './OrganicShapes?raw'

export default { title: 'Layouts/Groups and networks', id: 'organic-shapes' }

export const OfficeNetwork = {
  name: 'Draw stars, chains and rings clearly',
  render: () => (
    <Example
      title="Draw stars, chains and rings clearly"
      lead="Hubs, chains and rings in a network get an even shape."
      hint="Turn the shapes on and off and watch what changes."
      source={source}
      guide="../docs/guides/layouts.html#stars-chains-and-rings"
    >
      <OrganicShapes />
    </Example>
  )
}
