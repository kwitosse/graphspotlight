import { useMemo, useState } from 'react'
import { Graph, type GraphItemListOptions } from '@graphspotlight/react'
import { useLook } from './look'

const cast = {
  Romeo: [60, 40, 'Montague'],
  Juliet: [190, -40, 'Capulet'],
  Mercutio: [-60, 130, 'friend'],
  Benvolio: [-80, 20, 'Montague'],
  'Lord Montague': [-20, -100, 'Montague'],
  'Lord Capulet': [310, -120, 'Capulet'],
  Tybalt: [220, 120, 'Capulet'],
  Nurse: [350, 20, 'Capulet'],
  'Friar Laurence': [100, -140, 'friend']
} as const
const relations = [
  ['Romeo', 'loves', 'Juliet'],
  ['Tybalt', 'kills', 'Mercutio'],
  ['Romeo', 'kills', 'Tybalt'],
  ['Mercutio', 'is a friend of', 'Romeo'],
  ['Benvolio', 'is a cousin of', 'Romeo'],
  ['Lord Montague', 'is the father of', 'Romeo'],
  ['Lord Capulet', 'is the father of', 'Juliet'],
  ['Nurse', 'raises', 'Juliet'],
  ['Friar Laurence', 'marries', 'Juliet'],
  ['Friar Laurence', 'marries', 'Romeo']
] as const
/** Use the height of a phone and the width of a desktop. */
const [wide, tall] = innerWidth < 600 ? [0.8, 1.3] : [1, 1]
const graph = {
  nodes: Object.entries(cast).map(([id, [x, y, house]]) => ({
    id,
    label: id,
    position: { x: x * wide, y: y * tall },
    data: { house }
  })),
  edges: relations.map(([source, verb, target]) => ({
    id: `${source} ${verb} ${target}`,
    source,
    target
  }))
}
type Person = { house: string }

/** The words a screen reader says for each item. Without this, labels are used. */
const itemList: GraphItemListOptions<Person> = {
  label: 'People and relationships',
  itemLabel: (item) => {
    if (item.type === 'edge') return String(item.edge.id)
    const { label, data } = item.node
    return data?.house === 'friend'
      ? `${label}, friend`
      : `${label}, ${data?.house}`
  }
}

export function ScreenReader() {
  const look = useLook()
  const [spoken, setSpoken] = useState('')
  const styleRules = useMemo(() => {
    const tones = { Montague: 'blue', Capulet: 'red', friend: 'gray' } as const
    return {
      nodes: Object.entries(tones).map(([house, tone]) => ({
        id: house,
        when: (node: { data?: Person }) => node.data?.house === house,
        appearance: { node: look.tones[tone] }
      }))
    }
  }, [look])

  /** Only for this page: show the text of the focused item. */
  function listen(list: HTMLElement) {
    const id = list.getAttribute('aria-activedescendant')
    const row = id && document.getElementById(id)
    if (row) setSpoken(row.textContent ?? '')
  }

  return (
    <>
      <div
        onFocus={(event) => listen(event.target)}
        onKeyUp={(event) => listen(event.target as HTMLElement)}
      >
        <Graph
          className="surface"
          ariaLabel="Characters of Romeo and Juliet"
          graph={graph}
          theme={look.theme}
          interactionStyles={look.interactionStyles}
          styleRules={styleRules}
          itemList={itemList}
          fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
        />
      </div>
      <p className="status" role="status">
        {spoken ? (
          <>
            A screen reader says: <strong>{spoken}</strong>
          </>
        ) : (
          'Nothing is focused yet.'
        )}
      </p>
    </>
  )
}
