import { Example } from '../Example'
import { RerootTree } from './RerootTree'
import source from './RerootTree?raw'

export default { title: 'Layouts/Trees and rings', id: 'reroot-tree' }

export const PutAnyoneOnTop = {
  name: 'Put any person at the top of a tree',
  render: () => (
    <Example
      title="Put any person at the top of a tree"
      lead="Look at an org chart from one person's point of view. The arrows still show who reports to whom."
      hint="Click Aisha to see her team below her and the way up to Olivia."
      source={source}
    >
      <RerootTree />
    </Example>
  )
}
