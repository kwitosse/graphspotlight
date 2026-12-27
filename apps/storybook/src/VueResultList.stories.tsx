import { useEffect, useRef } from 'react'
import { Chrome, Source } from './Chrome'
import { mountServiceSearch } from './recipes/vue-result-list'
import source from './recipes/vue-result-list?raw'

export default {
  title: 'Interaction and filtering/Search and lists',
  id: 'vue-result-list'
}

export const FindServices = {
  name: 'Show results as a list in Vue',
  render: function FindServices() {
    const host = useRef<HTMLDivElement>(null)
    useEffect(() => {
      // Vue gets its own element, because React clears the outer one itself.
      const element = document.createElement('div')
      host.current?.append(element)
      const unmount = mountServiceSearch(element)
      return () => {
        unmount()
        element.remove()
      }
    }, [])
    return (
      <Chrome>
        <h1>Show results as a list in Vue</h1>
        <p>
          Search for “sto” or “cat” and press a result to select the service in
          the graph. A service that the filter hides stays in the list and says
          why it cannot be shown.
        </p>
        <div ref={host} />
        <Source source={source} />
      </Chrome>
    )
  }
}
