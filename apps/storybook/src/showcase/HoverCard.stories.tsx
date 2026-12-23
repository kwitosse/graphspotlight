import { Example } from '../Example'
import { HoverCard } from './HoverCard'
import source from './HoverCard?raw'

export default {
  title: 'Interaction and filtering/Selection and input',
  id: 'hover-card'
}

export const ShowDetailsOnHover = {
  name: 'Show details on hover',
  render: () => (
    <Example
      title="Show details on hover"
      lead="Point at a node to read more about it and see what it is connected to."
      hint="Point at Zeus. His parents and children stay bright, everyone else fades."
      source={source}
    >
      <HoverCard />
    </Example>
  )
}
