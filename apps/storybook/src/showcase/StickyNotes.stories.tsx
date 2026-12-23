import { Example } from '../Example'
import { StickyNotes } from './StickyNotes'
import source from './StickyNotes?raw'

export default { title: 'Nodes and edges/Annotations', id: 'node-notes' }

export const PinNotes = {
  name: 'Pin notes to nodes',
  render: () => (
    <Example
      title="Pin notes to nodes"
      lead="Keep remarks next to the things they are about, wherever those things move."
      hint="Drag Dr Marlow. The yellow note comes along."
      source={source}
    >
      <StickyNotes />
    </Example>
  )
}
