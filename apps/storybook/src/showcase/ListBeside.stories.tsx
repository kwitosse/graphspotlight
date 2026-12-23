import { Example } from '../Example'
import { ListBeside } from './ListBeside'
import source from './ListBeside?raw'

export default {
  title: 'Interaction and filtering/Search and lists',
  id: 'list-beside-graph'
}

export const AddSearchableList = {
  name: 'Add a searchable list to a graph',
  render: () => (
    <Example
      title="Add a searchable list to a graph"
      lead="The list and the graph always show the same selection. One component does the work."
      hint="Type Brazil in the search field, then choose the result."
      source={source}
    >
      <ListBeside />
    </Example>
  )
}
