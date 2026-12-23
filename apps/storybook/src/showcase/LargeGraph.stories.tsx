import { Example } from '../Example'
import { ArticleUniverse } from './LargeGraph'
import source from './LargeGraph?raw'

export default {
  title: 'Frameworks and performance/Larger graphs',
  id: 'large-graph'
}

export const DrawThousandsOfNodes = {
  name: 'Draw thousands of nodes with WebGL',
  render: () => (
    <Example
      title="Draw thousands of nodes with WebGL"
      lead="The graphics card draws the graph, so zooming and moving stay smooth."
      hint="Scroll to zoom into a topic, then drag the background to move around."
      source={source}
      guide="../docs/guides/gpu.html"
    >
      <ArticleUniverse />
    </Example>
  )
}
