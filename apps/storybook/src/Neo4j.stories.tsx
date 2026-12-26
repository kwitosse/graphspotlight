import { Chrome, Source } from './Chrome'
import { ResearchGraph } from './recipes/neo4j-expand'
import source from './recipes/neo4j-expand?raw'

export default {
  title: 'Editing, import and export/Neo4j',
  id: 'neo4j'
}

export const ExpandOnClick = {
  name: 'Load neighbors from Neo4j',
  render: () => (
    <Chrome>
      <h1>Load neighbors from Neo4j</h1>
      <p>
        Click a node to load its neighbors. The database is invented and lives
        in this page. Its answers have the shape of the Neo4j Query API.
      </p>
      <ResearchGraph />
      <Source source={source} />
    </Chrome>
  )
}
