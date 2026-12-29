import { Example } from '../Example'
import { LensView } from './LensView'
import source from './LensView?raw'

export default {
  title: 'Interaction and filtering/Lens',
  id: 'lens'
}

export const LookCloser = {
  name: 'Look closer without zooming',
  render: () => (
    <Example
      title="Look closer without zooming"
      lead="A lens follows the mouse and shows names that have no room in the whole picture. The rest stays where it is."
      hint="Move the mouse over the shelves. A click still selects what is in the middle of the lens."
      source={source}
      guide="../docs/guides/explore.html"
    >
      <LensView />
    </Example>
  )
}
