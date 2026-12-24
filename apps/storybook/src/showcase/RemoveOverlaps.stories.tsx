import { Example } from '../Example'
import { RemoveOverlaps } from './RemoveOverlaps'
import source from './RemoveOverlaps?raw'

export default {
  title: 'Layouts/Spacing and packing',
  id: 'remove-overlaps'
}

export const SeparateNodes = {
  name: 'Remove overlaps between nodes',
  render: () => (
    <Example
      title="Remove overlaps between nodes"
      lead="Large nodes make room for each other and move only as far as they need to."
      hint="Turn on Remove overlaps and find Amsterdam."
      source={source}
    >
      <RemoveOverlaps />
    </Example>
  )
}
