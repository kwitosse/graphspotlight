import { useMemo, useState } from 'react'
import {
  Graph,
  GraphLoading,
  type GraphLoadingProps
} from '@graphspotlight/react'

/** An invented network in which every new member knows two earlier ones. */
function createNetwork(size: number, seed: number) {
  let state = seed
  const random = (limit: number) => {
    state = (state * 48271) % 2147483647
    return state % limit
  }
  return {
    nodes: Array.from({ length: size }, (_, id) => ({ id: `${seed}-${id}` })),
    edges: Array.from({ length: size - 1 }, (_, index) =>
      [0, 1].map((link) => ({
        id: `${seed}-${index}-${link}`,
        source: `${seed}-${index + 1}`,
        target: `${seed}-${random(index + 1)}`
      }))
    ).flat()
  }
}

export function LargeNetwork() {
  const [seed, setSeed] = useState(1)
  const [isGerman, setGerman] = useState(false)
  const graph = useMemo(() => createNetwork(3000, seed), [seed])
  return (
    <>
      <button type="button" onClick={() => setSeed(seed + 1)}>
        Load another network
      </button>{' '}
      <label>
        <input
          type="checkbox"
          checked={isGerman}
          onChange={(event) => setGerman(event.target.checked)}
        />{' '}
        German text
      </label>
      {/* A new key starts over with an empty graph. */}
      <Graph
        key={seed}
        graph={graph}
        ariaLabel="Members of a network"
        style={{ width: '100%', height: 460 }}
      >
        <GraphLoading
          delayMs={100}
          labels={
            isGerman ? { loading: 'Das Netz wird angeordnet' } : undefined
          }
        />
      </Graph>
    </>
  )
}

const indicator: GraphLoadingProps = {
  className: 'indicator',
  children: <strong>Drawing 2,000 members …</strong>
}

export function OwnIndicator() {
  const graph = useMemo(() => createNetwork(2000, 7), [])
  return (
    <Graph
      graph={graph}
      ariaLabel="A network with its own indicator"
      style={{ width: '100%', height: 300 }}
    >
      <GraphLoading {...indicator} />
    </Graph>
  )
}
