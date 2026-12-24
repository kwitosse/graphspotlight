import { Example } from '../Example'
import { AlignCards } from './AlignCards'
import source from './AlignCards?raw'

export default {
  title: 'Editing, import and export/Move and resize',
  id: 'align-cards'
}

export const AlignAndSpace = {
  name: 'Align and space out nodes',
  render: () => (
    <Example
      title="Align and space out nodes"
      lead="Tidy up a hand-drawn diagram with the same tools a design app has."
      hint="Press “Align middle”, then “Space evenly across”. Ctrl+Z takes it back."
      source={source}
      guide="../docs/guides/editing.html"
    >
      <AlignCards />
    </Example>
  )
}
