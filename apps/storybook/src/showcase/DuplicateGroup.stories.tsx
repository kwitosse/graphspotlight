import { Example } from '../Example'
import { DuplicateGroup } from './DuplicateGroup'
import source from './DuplicateGroup?raw'

export default {
  title: 'Editing, import and export/Copy, paste and undo',
  id: 'duplicate-group'
}

export const CopyAndPaste = {
  name: 'Copy and paste part of a graph',
  render: () => (
    <Example
      title="Copy and paste part of a graph"
      lead="Build a structure once and reuse it. Copies keep the connections between their nodes."
      hint="Press “Duplicate”, then drag the copy. Ctrl+C, Ctrl+V and Ctrl+Z work too."
      source={source}
      guide="../docs/guides/editing.html"
    >
      <DuplicateGroup />
    </Example>
  )
}
