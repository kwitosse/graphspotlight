import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountFuzzySearch } from './recipes/fuzzy-search'
import source from './recipes/fuzzy-search?raw'

export default {
  title: 'Explore and filter/Fuzzy graph search',
  id: 'fuzzy-search'
}

export const FindByLabel = {
  name: 'Find graph items with a typo',
  render: function FindByLabel() {
    const host = useRef<HTMLDivElement>(null)
    const [key, setKey] = useState('')
    useEffect(() => {
      if (host.current) return mountFuzzySearch(host.current, setKey)
    }, [])
    return (
      <Chrome>
        <h1>Find graph items with a typo</h1>
        <p>
          Type <kbd>gatway</kbd> and press <kbd>Tab</kbd> to visit the results.
          Mirror and Health check match by ID. The two Gateways and their
          parallel links match by label. Press <kbd>Enter</kbd> on a result to
          focus that graph item.
        </p>
        <div ref={host} />
        <p>
          Focused item ID{' '}
          <output aria-label="Focused item ID">{key || 'None'}</output>
        </p>
        <Source source={source} />
      </Chrome>
    )
  }
}
