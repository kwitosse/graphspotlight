import { Example } from '../Example'
import { NovelCharacters } from './NovelCharacters'
import source from './NovelCharacters?raw'

export default {
  title: 'Editing, import and export/JSON and Graphology',
  id: 'novel-characters'
}

export const ShowGraphology = {
  name: 'Show a graph from Graphology',
  render: () => (
    <Example
      title="Show a graph from Graphology"
      lead="Keep working with your Graphology graph and pass it on. No conversion code needed."
      hint="Click Elizabeth to take her out of the story and see what is left."
      source={source}
      guide="../docs/guides/data.html"
    >
      <NovelCharacters />
    </Example>
  )
}
