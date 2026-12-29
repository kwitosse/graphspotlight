import { Example } from '../Example'
import { BookLabels } from './BookLabels'
import source from './BookLabels?raw'

export default { title: 'Nodes and edges/Label styles', id: 'book-labels' }

export const SeveralStyles = {
  name: 'Mix styles in one label',
  render: () => (
    <Example
      title="Mix styles in one label"
      lead="A bold title, a quiet second line and a colored number in the same label."
      hint="Click “order” in a card, then click its title."
      source={source}
    >
      <BookLabels />
    </Example>
  )
}
