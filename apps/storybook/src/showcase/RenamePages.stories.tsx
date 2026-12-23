import { Example } from '../Example'
import { RenamePages } from './RenamePages'
import source from './RenamePages?raw'

export default {
  title: 'Editing, import and export/Move and resize',
  id: 'rename-pages'
}

export const RenameByDoubleClick = {
  name: 'Rename a node with a double click',
  render: () => (
    <Example
      title="Rename a node with a double click"
      lead="Edit the name right where you see it, without a form or a dialog."
      hint="Double-click “Untitled page”, type “Helmets” and press Enter."
      source={source}
      guide="../docs/guides/editing.html"
    >
      <RenamePages />
    </Example>
  )
}
