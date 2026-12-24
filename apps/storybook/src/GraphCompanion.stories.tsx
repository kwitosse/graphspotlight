import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountGraphCompanion } from './recipes/graph-companion'
import source from './recipes/graph-companion?raw'
import { ServiceMapWithList } from './recipes/react-graph-companion'
import reactSource from './recipes/react-graph-companion?raw'
import { mountSingleChoiceList } from './recipes/single-choice-list'
import singleChoiceSource from './recipes/single-choice-list?raw'

export default {
  title: 'Interaction and filtering/Search and lists',
  id: 'graph-companion',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

function CompanionStory({ large = false }: { large?: boolean }) {
  const container = useRef<HTMLDivElement>(null)
  const fixture = useRef<ReturnType<typeof mountGraphCompanion>>()
  const [selected, setSelected] = useState('')
  const [hidden, setHidden] = useState(false)
  const [paged, setPaged] = useState(large)
  useEffect(() => {
    if (!container.current) return
    const mounted = mountGraphCompanion(
      container.current,
      large ? 'large' : 'connections',
      large ? 25 : undefined
    )
    fixture.current = mounted
    const stop = mounted.exploration.subscribe(() =>
      setSelected(mounted.selectedEdgeIds().join(', '))
    )
    return () => {
      stop()
      mounted.dispose()
      fixture.current = undefined
    }
  }, [large])

  return (
    <Chrome>
      <h1>
        {large
          ? 'Page through a long result list'
          : 'Tell apart connections with the same label'}
      </h1>
      <p>
        {large
          ? 'Browse 1,000 nodes and 999 links. Try searching for link-999 from the first page.'
          : 'Several connections share the label Supplies, and one label matches a generated name. Tab to the second A-to-B connection, then use Space on its checkbox.'}
      </p>
      <div className="catalog-controls">
        {large ? (
          <>
            <label>
              <input
                type="checkbox"
                checked={paged}
                onChange={(event) => {
                  setPaged(event.target.checked)
                  fixture.current?.remount(
                    event.target.checked ? 25 : undefined
                  )
                }}
              />{' '}
              Show 25 per page
            </label>
            <button type="button" onClick={() => fixture.current?.removeTail()}>
              Remove last 24 links
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => fixture.current?.reverse()}>
              Reverse item order
            </button>
            <button
              type="button"
              aria-pressed={hidden}
              onClick={() => {
                fixture.current?.hideSecond(!hidden)
                setHidden(!hidden)
              }}
            >
              Hide second parallel edge
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => fixture.current?.remount(paged ? 25 : undefined)}
        >
          Recreate the list
        </button>
      </div>
      <p>
        Selected edge IDs <code data-selected-edges>{selected || 'None'}</code>
      </p>
      <div ref={container} />
      <button
        type="button"
        onClick={() => fixture.current?.exploration.setQuery('')}
      >
        Clear search
      </button>
      <Source source={source} />
    </Chrome>
  )
}

export const DistinguishConnections = {
  name: 'Tell apart connections with the same label',
  render: () => <CompanionStory />
}

export const PageResults = {
  name: 'Page through a long result list',
  render: () => <CompanionStory large />
}

export const AddListInReact = {
  name: 'Add an accessible list in React',
  render: () => (
    <Chrome>
      <h1>Add an accessible list in React</h1>
      <p>
        Search the services and select one with the keyboard. The list and the
        graph share one selection.
      </p>
      <ServiceMapWithList />
      <Source source={reactSource} />
    </Chrome>
  )
}

export const ChooseOneItem = {
  name: 'Choose one item from a list',
  render: function ChooseOneItemStory() {
    const container = useRef<HTMLDivElement>(null)
    const [selected, setSelected] = useState('')
    useEffect(() => mountSingleChoiceList(container.current!, setSelected), [])
    return (
      <Chrome>
        <h1>Choose one item from a list</h1>
        <p>
          Search for a service or its team, then press Enter or Space on a name.
          The choice replaces the previous one.
        </p>
        <div ref={container} />
        <output aria-label="Selected service">{selected || 'None'}</output>
        <Source source={singleChoiceSource} />
      </Chrome>
    )
  }
}
