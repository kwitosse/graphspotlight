import { useEffect, useRef, useState } from 'react'
import type { Meta } from '@storybook/react-vite'
import { Chrome, Source } from './Chrome'
import { ServiceMap } from './showcase/ServiceMap'
import source from './showcase/ServiceMap?raw'
import data from '../.generated/index-data.json'

const meta = { title: 'Getting started', id: 'start' } satisfies Meta
export default meta

const normalize = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

export const FindAFeature = {
  name: 'Try a graph',
  render: function BrowseTasks() {
    const [query, setQuery] = useState('')
    const [selectedTask, setTask] = useState('')
    const results = useRef<HTMLDivElement>(null)
    // The list opens below the cards, often outside the visible area.
    useEffect(() => {
      if (selectedTask)
        results.current?.scrollIntoView({
          block: 'nearest',
          behavior: 'smooth'
        })
    }, [selectedTask])
    const words = normalize(query).split(' ').filter(Boolean)
    const matchesQuery = (text: string) => {
      const index = normalize(text)
      return words.every((word) => index.includes(word))
    }
    const playgrounds = words.length
      ? data.playgrounds.filter(({ title, description, search }) =>
          matchesQuery(title + ' ' + description + ' ' + search)
        )
      : []
    const groups = data.groups
      .filter(({ task }) => words.length > 0 || task === selectedTask)
      .map((group) => ({
        ...group,
        stories: group.stories.filter((story) =>
          matchesQuery(
            group.name +
              ' ' +
              story.title +
              ' ' +
              story.description +
              ' ' +
              story.search
          )
        )
      }))
      .filter((group) => group.stories.length)
    const matches = groups.reduce(
      (total, group) => total + group.stories.length,
      0
    )
    const reference =
      './?path=/story/api-index--browse-exports' +
      (query.trim() ? '&q=' + encodeURIComponent(query.trim()) : '')
    return (
      <Chrome compact>
        <header className="example-heading">
          <h1>Try a graph</h1>
          <p>
            An online shop and the services behind it. Click one, drag it, or
            find it by name.
          </p>
        </header>
        <ServiceMap />
        <section className="task-browser" aria-labelledby="browse-tasks">
          <div className="task-heading">
            <h2 id="browse-tasks">Find an example</h2>
            <a href={reference} target="_top">
              Browse public API exports
            </a>
          </div>
          <label className="catalog-search-label" htmlFor="catalog-search">
            Search examples by task or feature
          </label>
          <input
            id="catalog-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by task or feature…"
          />
          {!words.length && (
            <div
              className="task-grid"
              aria-label="Example tasks"
              style={{
                gridTemplateColumns:
                  'repeat(auto-fit, minmax(min(100%, 18rem), 1fr))'
              }}
            >
              {data.groups.map(({ task, name, summary }) => (
                <button
                  key={task}
                  type="button"
                  aria-pressed={selectedTask === task}
                  onClick={() => setTask(selectedTask === task ? '' : task)}
                >
                  <strong>{name}</strong>
                  <span>{summary}</span>
                </button>
              ))}
            </div>
          )}
          {words.length > 0 && (
            <p role="status">
              {matches > 0 || playgrounds.length === 0
                ? matches +
                  (matches === 1 ? ' matching example' : ' matching examples')
                : playgrounds.length +
                  (playgrounds.length === 1
                    ? ' matching API playground'
                    : ' matching API playgrounds')}
            </p>
          )}
          <div ref={results}>
            {groups.map((group) => (
              <section key={group.task} aria-label={group.name}>
                <h3>{group.name}</h3>
                <ul className="catalog-index">
                  {group.stories.map((story) => (
                    <li key={story.id}>
                      <a href={'./?path=/story/' + story.id} target="_top">
                        {story.title}
                      </a>
                      <span className="muted">{story.description}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          {playgrounds.length > 0 && (
            <section aria-labelledby="matching-playgrounds">
              <h3 id="matching-playgrounds">API playgrounds</h3>
              <ul className="catalog-index">
                {playgrounds.map(({ id, title, description }) => (
                  <li key={id}>
                    <a href={'./?path=/story/' + id} target="_top">
                      {title}
                    </a>
                    <span className="muted">{description}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </section>
        <Source label="Show the code of this graph" source={source} />
      </Chrome>
    )
  }
}
