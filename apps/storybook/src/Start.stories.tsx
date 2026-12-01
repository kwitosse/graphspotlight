import { useState } from 'react'
import type { Meta } from '@storybook/react-vite'
import { Chrome } from './Chrome'
import data from '../.generated/index-data.json'

const meta = { title: 'Start here', id: 'start' } satisfies Meta
export default meta

const normalize = (text: string) =>
  text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')

export const FindAFeature = {
  name: 'Find a feature',
  render: function Search() {
    const [query, setQuery] = useState('')
    const [scope, setScope] = useState('all')
    const words = normalize(query).split(' ').filter(Boolean)
    const matched = (search: string) =>
      words.every((word) => normalize(search).includes(word))
    const groups = data.groups
      .map((group) => ({
        ...group,
        stories: group.stories.filter(
          (story) =>
            (scope === 'all' || scope === story.kind) &&
            matched(story.title + ' ' + story.search)
        )
      }))
      .filter((group) => group.stories.length)
    const count = groups.reduce(
      (total, group) => total + group.stories.length,
      0
    )
    return (
      <Chrome>
        <h1>Find a feature</h1>
        <p>
          Run a GraphSpotlight example, check its behavior, and copy the public
          API code.
        </p>
        <p>
          <a href="./?path=/story/api-index--browse-exports" target="_top">
            Browse public API exports
          </a>
        </p>
        <label htmlFor="catalog-search">Search by task, feature or API</label>
        <input
          id="catalog-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Waterpipe, SVG, shortestPath…"
        />
        <label>
          Show{' '}
          <select
            value={scope}
            onChange={(event) => setScope(event.target.value)}
          >
            <option value="all">All features</option>
            <option value="contract">Executable contracts</option>
            <option value="recipe">API playgrounds</option>
            <option value="demo">Live examples</option>
          </select>
        </label>
        <p role="status">
          {count} {count === 1 ? 'story' : 'stories'}
        </p>
        {groups.map((group) => (
          <section aria-label={group.name} key={group.name}>
            <h2>{group.name}</h2>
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
      </Chrome>
    )
  }
}
