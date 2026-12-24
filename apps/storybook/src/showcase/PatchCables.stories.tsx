import { Example } from '../Example'
import { PatchCables } from './PatchCables'
import source from './PatchCables?raw'

export default {
  title: 'Editing, import and export/Connections',
  id: 'patch-cables'
}

export const ConnectByDragging = {
  name: 'Connect nodes by dragging',
  render: () => (
    <Example
      title="Connect nodes by dragging"
      lead="Pull a line from one port to another. Ports that do not fit refuse the connection."
      hint="Drag from the dot on the keyboard to the free input of the mixer."
      source={source}
      guide="../docs/guides/editing.html"
    >
      <PatchCables />
    </Example>
  )
}
