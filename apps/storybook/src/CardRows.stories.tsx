import { Chrome, Source } from './Chrome'
import { ColumnLineage } from './recipes/card-rows'
import source from './recipes/card-rows?raw'

export default {
  title: 'Nodes and edges/Card rows',
  id: 'card-rows'
}

export const ColumnsOfTables = {
  name: 'Connect edges to rows inside a card',
  render: () => (
    <Chrome>
      <h1>Connect edges to rows inside a card</h1>
      <p>
        Wrap each row in <code>GraphRow</code> and name the rows in the edges.
        Click a column to see where it comes from and where it goes. Close a
        table, and its lines follow.
      </p>
      <ColumnLineage />
      <Source source={source} />
    </Chrome>
  )
}
