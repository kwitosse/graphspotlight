import { Example } from '../Example'
import { TypedOutline } from './TypedOutline'
import source from './TypedOutline?raw'

export default {
  title: 'Editing, import and export/Lists and tables',
  id: 'typed-outline'
}

export const TurnListIntoTree = {
  name: 'Turn an indented list into a tree',
  render: () => (
    <Example
      title="Turn an indented list into a tree"
      lead="Type or paste a list. Every indented line becomes a branch while you type."
      hint="Add a line under “Order pizza” and watch the new branch grow."
      source={source}
      guide="../docs/guides/data.html"
    >
      <TypedOutline />
    </Example>
  )
}
