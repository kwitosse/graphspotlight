import { Example } from '../Example'
import { FloorPlan } from './FloorPlan'
import source from './FloorPlan?raw'

export default {
  title: 'Editing, import and export/Move and resize',
  id: 'floor-plan'
}

export const ResizeByCorner = {
  name: 'Resize boxes by dragging a corner',
  render: () => (
    <Example
      title="Resize boxes by dragging a corner"
      lead="Let people plan with real sizes. Boxes snap to a grid and stay within your limits."
      hint="Drag a corner of the stage. Click another stand to resize that one."
      source={source}
      guide="../docs/guides/editing.html"
    >
      <FloorPlan />
    </Example>
  )
}
