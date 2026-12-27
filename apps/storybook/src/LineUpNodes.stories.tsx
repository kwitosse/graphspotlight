import { Chrome, Source } from './Chrome'
import { RoomPlan } from './recipes/line-up-nodes'
import source from './recipes/line-up-nodes?raw'

export default {
  title: 'Editing, import and export/Move and resize',
  id: 'line-up-nodes'
}

export const LineUpNodes = {
  name: 'Line up nodes while dragging',
  render: () => (
    <Chrome>
      <h1>Line up nodes while dragging</h1>
      <p>
        Drag a room. When its edge or center meets another room, or the gaps
        become equal, it stays there and lines show why. Hold Ctrl or Command to
        move it freely. With a grid, Shift and an arrow key moves the focused
        room to the next line.
      </p>
      <RoomPlan />
      <Source source={source} />
    </Chrome>
  )
}
