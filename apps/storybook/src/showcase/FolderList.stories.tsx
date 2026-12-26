import { Example } from '../Example'
import { FolderList as Graph } from './FolderList'
import source from './FolderList?raw'

export default { title: 'Layouts/Trees and rings', id: 'indented-layout' }

export const FoldersAndFiles = {
  name: 'Show a tree like a folder list',
  render: () => (
    <Example
      title="Show a tree like a folder list"
      lead="One line per file, like in a file manager."
      hint="Click the pages folder to close it."
      guide="../docs/guides/layouts.html"
      source={source}
    >
      <Graph />
    </Example>
  )
}
