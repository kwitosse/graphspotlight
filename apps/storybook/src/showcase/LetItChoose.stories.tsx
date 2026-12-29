import { Example } from '../Example'
import { LetItChoose } from './LetItChoose'
import source from './LetItChoose?raw'

export default { title: 'Layouts/Let it choose', id: 'let-it-choose' }

export const LayersOrNot = {
  name: 'Let the graph choose its layout',
  render: () => (
    <Example
      title="Let the graph choose its layout"
      lead="A graph with a clear direction gets layers when that hides no names. Any other graph gets the usual picture."
      hint="Switch between the data and read why each one looks the way it does."
      source={source}
    >
      <LetItChoose />
    </Example>
  )
}
