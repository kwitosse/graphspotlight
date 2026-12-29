import { Example } from '../Example'
import { TramVideo } from './TramVideo'
import source from './TramVideo?raw'

export default {
  title: 'Editing, import and export/Save a video',
  id: 'video'
}

export const SaveAVideo = {
  name: 'Save a video',
  render: () => (
    <Example
      title="Save a video"
      lead="Record how a tram grew over the years, or record your own steps, and use the video in a talk or a message."
      hint="Record all years. Or choose “Record what I do”, move the graph and stop."
      source={source}
      guide="../docs/concepts/video-export.html"
    >
      <TramVideo />
    </Example>
  )
}
