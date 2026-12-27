import { createOverviewGroups } from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'
import {
  Graph,
  GraphControls,
  GraphDetails,
  GraphMinimap,
  GraphSearch
} from '@graphspotlight/react'
import { useLook } from './look'

const topics = ['Cooking', 'Travel', 'Music', 'Garden', 'Science', 'Film']
// Always the same numbers, so that the picture stays the same.
let state = 1
const random = () => (state = (state * 48271) % 2147483647) / 2147483647
const below = (limit: number) => Math.floor(random() * limit)

/** Pages link mostly to the first pages of their own chapter. */
const pages = Array.from({ length: 6000 }, (_, id) => {
  // The topics differ in size, and so do their eight chapters.
  const topic = Math.floor(random() ** 1.6 * topics.length)
  return { id, topic, chapter: Math.floor(random() ** 1.4 * 8) }
})
const chapters = new Map<number, number[]>()
for (const { id, topic, chapter } of pages) {
  const key = topic * 8 + chapter
  chapters.set(key, [...(chapters.get(key) ?? []), id])
}
const graph = {
  nodes: pages.map(({ id, topic }) => ({
    id,
    label: `${topics[topic]} ${id}`
  })),
  edges: pages.flatMap(({ id, topic, chapter }) =>
    [0, 1].flatMap((link) => {
      const far = random() < 0.012
      const list = chapters.get(
        (far && random() < 0.4 ? below(topics.length) : topic) * 8 +
          (far ? below(8) : chapter)
      )
      const target = list?.[Math.floor(random() ** 3 * list.length)]
      return target !== undefined && target !== id
        ? { id: `${id}-${link}`, source: id, target }
        : []
    })
  )
}
const overview = createOverviewGroups(createGraphStore(graph).snapshot())

export function WebPages() {
  const look = useLook()
  return (
    <Graph
      className="surface"
      ariaLabel="Pages of a website in groups"
      graph={graph}
      {...overview}
      theme={look.theme}
      interactionStyles={look.interactionStyles}
    >
      <GraphSearch openGroups />
      <GraphDetails openGroups />
      <GraphMinimap />
      <GraphControls />
    </Graph>
  )
}
