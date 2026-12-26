import { Chrome, Source } from './Chrome'
import cities from './recipes/explore/cities?raw'
import { Explorer } from './recipes/explore/Explorer'
import explorer from './recipes/explore/Explorer?raw'
import files from './recipes/explore/files?raw'
import saved from './recipes/explore/saved?raw'
import steps from './recipes/explore/useSteps?raw'

export default {
  title: 'Interaction and filtering/Explore step by step',
  id: 'explore-step-by-step'
}

export const Explore = {
  name: 'Expand, undo, save and export',
  render: () => (
    <Chrome>
      <h1>Expand, undo, save and export</h1>
      <p>
        Click a city to load the train lines from there. The lines are invented.
        Go back one step, save the graph and restore it after a reload, or
        download it as a picture or as tables.
      </p>
      <Explorer />
      <Source source={[explorer, steps, saved, files, cities].join('\n\n')} />
    </Chrome>
  )
}
