import { Example } from '../Example'
import { EditWithKeys } from './EditWithKeys'
import source from './EditWithKeys?raw'

export default {
  title: 'Editing, import and export/Edit without a mouse',
  id: 'edit-with-keys'
}

export const HandlesByKeyboard = {
  name: 'Resize, bend and reconnect with the keyboard',
  render: () => (
    <Example
      title="Resize, bend and reconnect with the keyboard"
      lead="Every handle of the editor also works without a pointer, and screen readers hear each change."
      hint="Press Tab until a handle has a blue ring. Move it with the arrow keys, then press Enter, or Escape to cancel."
      source={source}
      guide="../docs/guides/editing.html"
    >
      <EditWithKeys />
    </Example>
  )
}
