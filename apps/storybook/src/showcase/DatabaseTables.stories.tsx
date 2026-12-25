import { Example } from '../Example'
import { DatabaseTables } from './DatabaseTables'
import source from './DatabaseTables?raw'

export default { title: 'Nodes and edges/Badges and charts', id: 'table-cards' }

export const ReadLibrary = {
  name: 'Draw database tables',
  render: () => (
    <Example
      title="Draw database tables"
      lead="Every table lists its columns. The lines show which table points to which."
      hint="Drag the loans table and watch its lines keep up."
      source={source}
    >
      <DatabaseTables />
    </Example>
  )
}
