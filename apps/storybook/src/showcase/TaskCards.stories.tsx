import { Example } from '../Example'
import { TaskCards } from './TaskCards'
import source from './TaskCards?raw'

export default { title: 'Nodes and edges/HTML cards', id: 'html-cards' }

export const PlanMove = {
  name: 'Use HTML cards as nodes',
  render: () => (
    <Example
      title="Use HTML cards as nodes"
      lead="Put your own React components into the graph, with working buttons and inputs."
      hint="Tick Sign the lease. Painting is up next."
      source={source}
    >
      <TaskCards />
    </Example>
  )
}
